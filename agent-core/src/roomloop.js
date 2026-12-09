// agent-core · room orchestrator — a multi-agent team working a task inside one thread
import path from 'node:path';
import { config } from './config.js';
import { runCodexPhase, provisionWorkspace, workspaceDiff } from './codex.js';
import { randomUUID } from 'node:crypto';

const now = () => Date.now();

export function createRoomOrchestrator(rooms, broadcast) {
  const runningTasks = new Map(); // roomId -> Promise

  const send = (roomId, msg) => {
    broadcast?.(roomId, { type: 'room:message', message: msg });
    return msg;
  };
  const sysMsg = (roomId, text, kind = 'status') => send(roomId, rooms.addMessage(roomId, { authorKind: 'system', kind, text }));
  const roomState = (roomId) => broadcast?.(roomId, { type: 'room:state' });
  const typing = (roomId, agent, on) => broadcast?.(roomId, { type: 'room:typing', agentId: agent.id, name: agent.name, on });

  const transcript = (roomId, budget = 12_000) => {
    const lines = rooms.listMessages(roomId, 40)
      .filter(m => m.kind !== 'log')
      .map(m => `${m.authorName ?? m.authorKind}: ${m.text}`.slice(0, 800));
    let out = lines.join('\n');
    if (out.length > budget) out = out.slice(out.length - budget);
    return out;
  };

  const agentsOf = (room) => room.memberAgentIds.map(id => rooms.getAgent(id)).filter(Boolean);
  const pick = (agents, role) => agents.find(a => a.roleHint.toLowerCase() === role) ?? agents.find(a => a.name.toLowerCase().includes(role)) ?? agents[0];

  async function agentTurn(roomId, agent, phasePrompt, phaseLabel, msgKind) {
    const account = config.accounts.find(a => a.id === agent.accountId) ?? null;
    typing(roomId, agent, true);
    send(roomId, rooms.addMessage(roomId, { authorKind: 'system', kind: 'log', authorAgentId: agent.id, text: `${agent.name} is working (${phaseLabel})…` }));
    try {
      const res = await runCodexPhase({
        account,
        prompt: phasePrompt,
        cwd: rooms.getTask(roomId)?.workspace ?? config.dataDir,
        onEvent: (role, level, text) => {
          send(roomId, rooms.addMessage(roomId, { authorKind: 'system', kind: 'log', authorAgentId: agent.id, text }));
        }
      });
      return { res, agent };
    } finally {
      typing(roomId, agent, false);
    }
  }

  const artifact = (type, title, body, author, simulated, status = 'pending') => ({
    id: randomUUID(), type, title, body, status, version: 1,
    author, simulated: !!simulated, createdAt: now(), comments: []
  });

  // ── the phases ─────────────────────────────────────────────────────────────
  async function doPlan(roomId, task, feedback = null) {
    const room = rooms.getRoom(roomId);
    const agents = agentsOf(room);
    const planner = pick(agents, 'planner');
    const specialists = agents.filter(a => a.id !== planner.id && a.roleHint === 'Specialist').slice(0, 3);

    // specialists contribute short takes first — the team actually converses
    for (const sp of specialists) {
      const { res } = await agentTurn(roomId, sp,
        `You are ${sp.name}, ${sp.persona}\nTASK: ${task.prompt}\nThe team is about to plan this. Give a SHORT take (max 6 lines): what you'd watch out for or would own. Plain text, no markdown headers.`,
        'brainstorm', 'chat');
      if (res.ok && res.text.trim()) {
        send(roomId, rooms.addMessage(roomId, { authorKind: 'agent', authorAgentId: sp.id, kind: 'chat', text: res.text.trim() }));
      }
    }

    const { res } = await agentTurn(roomId, planner,
      [
        `You are ${planner.name}, the team's planner. PERSONA: ${planner.persona}`,
        `Team transcript so far:\n${transcript(roomId)}`,
        ``,
        `Write the team's plan for this task. Markdown, start with "## Task checklist" as - [ ] items, then approach, file/endpoint changes, risks, verification strategy. Do NOT modify files.`,
        task.prompt,
        feedback ? `\nTHE OPERATOR REJECTED THE PREVIOUS PLAN. Their feedback — incorporate every point:\n${feedback}` : ''
      ].join('\n'),
      'planning', 'plan');
    if (!res.ok) return taskFail(roomId, task, res.error);

    const autoApprove = room.policy === 'always_proceed';
    const body = res.text || '(empty response)';
    send(roomId, rooms.addMessage(roomId, {
      authorKind: 'agent', authorAgentId: planner.id, kind: 'plan', text: body,
      artifact: artifact('plan', `Plan — ${task.prompt.slice(0, 60)}`, body, planner.name, res.simulated, autoApprove ? 'approved' : 'pending')
    }));
    task.tokensUsed += res.tokens ?? 0;

    if (autoApprove) {
      sysMsg(roomId, 'Plan auto-approved (Always Proceed) — building.');
      return doBuild(roomId, task);
    }
    task.status = 'awaiting_plan_review';
    task.phase = 'build';
    rooms.setTask(roomId, task);
    rooms.setBusy(roomId, false);
    sysMsg(roomId, `${planner.name} is holding the plan for your approval. Tap the plan message → Approve, or request changes.`, 'gate');
    roomState(roomId);
  }

  async function doBuild(roomId, task, feedback = null) {
    const room = rooms.getRoom(roomId);
    const agents = agentsOf(room);
    const builder = pick(agents, 'builder');
    const planMsg = rooms.listMessages(roomId).findLast(m => m.artifact?.type === 'plan');
    const planBody = planMsg?.artifact?.body ?? planMsg?.text ?? '';

    const ws = task.workspace ?? (await provisionWorkspace(config.dataDir, config.workspaceRoot, task.id)).dir;
    task.workspace = ws;
    rooms.setTask(roomId, task);
    task.status = 'running'; task.phase = 'build'; rooms.setTask(roomId, task);

    const { res } = await agentTurn(roomId, builder,
      [
        `You are ${builder.name}, the team's builder. PERSONA: ${builder.persona}`,
        `Transcript:\n${transcript(roomId)}`,
        ``,
        `Execute the approved plan in the working directory. Smallest coherent changes. Then list exactly what you changed and why.`,
        `APPROVED PLAN:\n${planBody}`,
        task.prompt,
        feedback ? `\nOPERATOR FEEDBACK TO APPLY:\n${feedback}` : ''
      ].join('\n'),
      'building', 'build');
    if (!res.ok) return taskFail(roomId, task, res.error);

    const { stat, diff } = await workspaceDiff(ws);
    const truncated = diff.length > 20_000 ? diff.slice(0, 20_000) + '\n… (diff truncated)' : diff;
    const body = [
      res.text || '(empty response)',
      ``, `## Diffstat`, '```', stat || '(no tracked file changes)', '```',
      truncated ? `\n## Diff vs HEAD\n\`\`\`\n${truncated}\n\`\`\`` : ''
    ].join('\n');
    const autoApprove = room.policy !== 'review_all';
    send(roomId, rooms.addMessage(roomId, {
      authorKind: 'agent', authorAgentId: builder.id, kind: 'build', text: body,
      artifact: artifact('walkthrough', `Walkthrough — ${task.prompt.slice(0, 60)}`, body, builder.name, res.simulated, autoApprove ? 'approved' : 'pending')
    }));
    task.tokensUsed += res.tokens ?? 0;

    if (room.policy === 'review_all') {
      task.status = 'awaiting_artifact_review'; task.phase = 'verify';
      rooms.setTask(roomId, task); rooms.setBusy(roomId, false);
      sysMsg(roomId, `${builder.name} is holding the walkthrough for your review.`, 'gate');
      roomState(roomId);
      return;
    }
    return doReview(roomId, task);
  }

  async function doReview(roomId, task) {
    const room = rooms.getRoom(roomId);
    const agents = agentsOf(room);
    const reviewer = pick(agents, 'reviewer');
    task.status = 'running'; task.phase = 'review'; rooms.setTask(roomId, task);

    const { res } = await agentTurn(roomId, reviewer,
      [
        `You are ${reviewer.name}, the team's reviewer. PERSONA: ${reviewer.persona}`,
        `Transcript:\n${transcript(roomId)}`,
        ``,
        `Review the work that was just built. If it is acceptable, say so explicitly and note anything risky. If it is NOT acceptable, answer starting with "CHANGES REQUIRED:" and list precise fixes. Be brief.`,
        task.prompt
      ].join('\n'),
      'reviewing', 'review');
    if (!res.ok) return taskFail(roomId, task, res.error);

    send(roomId, rooms.addMessage(roomId, { authorKind: 'agent', authorAgentId: reviewer.id, kind: 'review', text: res.text || '(empty response)' }));
    task.tokensUsed += res.tokens ?? 0;

    // simulate mode cannot judge — treat its reviewer as approving so the loop can complete.
    const wantsChanges = !res.simulated && /CHANGES REQUIRED/i.test(res.text ?? '');
    if (wantsChanges && (task.reviewRound ?? 0) < 2) {
      task.reviewRound = (task.reviewRound ?? 0) + 1;
      const builder = pick(agents, 'builder');
      sysMsg(roomId, `${reviewer.name} requested changes — ${builder.name} is fixing (round ${task.reviewRound}).`);
      return doBuild(roomId, task, res.text);
    }
    return doVerify(roomId, task);
  }

  async function doVerify(roomId, task) {
    const room = rooms.getRoom(roomId);
    const agents = agentsOf(room);
    const verifier = pick(agents, 'verifier');
    task.status = 'running'; task.phase = 'verify'; rooms.setTask(roomId, task);

    const { res } = await agentTurn(roomId, verifier,
      [
        `You are ${verifier.name}, the team's verifier. PERSONA: ${verifier.persona}`,
        `Transcript:\n${transcript(roomId)}`,
        ``,
        `Verify the change: build it, typecheck/lint if available, run the most relevant tests, inspect the diff for regressions. Report a compact evidence table and an explicit verdict: PASS or FAIL.`,
        task.prompt
      ].join('\n'),
      'verifying', 'verification');
    if (!res.ok) return taskFail(roomId, task, res.error);

    const autoApprove = room.policy !== 'review_all';
    const body = res.text || '(empty response)';
    send(roomId, rooms.addMessage(roomId, {
      authorKind: 'agent', authorAgentId: verifier.id, kind: 'verification', text: body,
      artifact: artifact('verification', `Verification — ${task.prompt.slice(0, 60)}`, body, verifier.name, res.simulated, autoApprove ? 'approved' : 'pending')
    }));
    task.tokensUsed += res.tokens ?? 0;

    if (room.policy === 'review_all') {
      task.status = 'awaiting_artifact_review'; task.phase = 'done';
      rooms.setTask(roomId, task); rooms.setBusy(roomId, false);
      sysMsg(roomId, `${verifier.name} is holding the verification report for your review.`, 'gate');
      roomState(roomId);
      return;
    }
    return taskDone(roomId, task);
  }

  function taskDone(roomId, task) {
    task.status = 'done'; task.phase = 'done';
    rooms.setTask(roomId, task);
    rooms.setBusy(roomId, false);
    sysMsg(roomId, `Task complete — ${Math.round((task.tokensUsed ?? 0))} tokens. Artifacts are in the thread; the diff is in the walkthrough.`, 'status');
    roomState(roomId);
  }

  function taskFail(roomId, task, error) {
    task.status = 'failed'; task.error = String(error ?? 'unknown');
    rooms.setTask(roomId, task);
    rooms.setBusy(roomId, false);
    sysMsg(roomId, `Task halted — ${error ?? 'unknown error'}. Fix the cause (or switch LUNA_MODE=simulate to demo) and re-dispatch.`, 'error');
    roomState(roomId);
  }

  // ── public API ─────────────────────────────────────────────────────────────
  function startTask(roomId, prompt, title) {
    const room = rooms.getRoom(roomId);
    if (!room) throw httpish(404, 'room not found');
    if (room.busy) throw httpish(409, 'the team is already on a task — wait for the current one');
    const agents = agentsOf(room);
    if (agents.length === 0) throw httpish(400, 'no agents in this room — add at least one agent (Fleet tab)');

    const task = {
      id: randomUUID(),
      prompt: String(prompt).trim().slice(0, 4000),
      title: title?.trim() || String(prompt).trim().slice(0, 80),
      status: 'running', phase: 'plan',
      reviewRound: 0,
      tokensUsed: 0,
      createdAt: now(),
      workspace: null
    };
    rooms.addMessage(roomId, { authorKind: 'operator', kind: 'chat', text: task.prompt });
    sendRoomMessage(roomId);
    rooms.setTask(roomId, task);
    rooms.setBusy(roomId, true);
    roomState(roomId);

    const p = (async () => {
      try { await doPlan(roomId, task); }
      catch (err) { taskFail(roomId, task, err?.message ?? err); }
      finally { roomState(roomId); }
    })();
    runningTasks.set(roomId, p);
    return task;
  }

  const sendRoomMessage = (roomId) => { // broadcast the operator message too
    const last = rooms.listMessages(roomId, 1)[0];
    if (last) broadcast?.(roomId, { type: 'room:message', message: last });
  };

  async function decide(roomId, messageId, action, text) {
    const msg = rooms.listMessages(roomId).find(m => m.id === messageId);
    if (!msg?.artifact) throw httpish(404, 'gate message not found');
    const artifact = msg.artifact;
    const task = rooms.getTask(roomId);

    if (action === 'comment') {
      rooms.addArtifactComment(roomId, messageId, 'Operator', String(text ?? '').slice(0, 4000));
      roomState(roomId);
      return { ok: true };
    }

    if (action === 'approve') {
      rooms.patchArtifactMessage(roomId, messageId, { status: 'approved' });
      sysMsg(roomId, `Operator approved the ${artifact.type}.`);
      roomState(roomId);
      if (!task) return { ok: true };
      task.workspace = task.workspace; // persist
      const resume =
        artifact.type === 'plan' ? () => doBuild(roomId, { ...task, status: 'running' }) :
        artifact.type === 'walkthrough' ? () => doReview(roomId, { ...task, status: 'running' }) :
        () => taskDone(roomId, task);
      // only continue the pipeline for the gate this task is actually waiting on
      if ((artifact.type === 'plan' && task.phase === 'build') ||
          (artifact.type === 'walkthrough' && task.phase === 'verify') ||
          artifact.type === 'verification') {
        rooms.setBusy(roomId, true);
        const t = { ...task, status: 'running' };
        // keep object identity by patching store copy
        const live = rooms.getTask(roomId);
        const resumeTask = live ?? t;
        void (async () => {
          try { await resume(); } catch (err) { taskFail(roomId, resumeTask, err?.message ?? err); } finally { roomState(roomId); }
        })();
      }
      return { ok: true };
    }

    if (action === 'changes') {
      const feedback = String(text ?? '').trim();
      if (!feedback) throw httpish(400, 'feedback is required for changes');
      rooms.addArtifactComment(roomId, messageId, 'Operator', `Changes requested: ${feedback.slice(0, 4000)}`);
      rooms.patchArtifactMessage(roomId, messageId, { status: 'changes_requested', version: (artifact.version ?? 1) + 1, comments: rooms.listMessages(roomId).find(m => m.id === messageId)?.artifact?.comments });
      sysMsg(roomId, `Operator requested changes on the ${artifact.type} — reworking.`);
      roomState(roomId);
      const live = rooms.getTask(roomId);
      if (live) {
        rooms.setBusy(roomId, true);
        void (async () => {
          try {
            if (artifact.type === 'plan') await doPlanRevision(roomId, live, feedback);
            else if (artifact.type === 'walkthrough') await doBuildRevision(roomId, live, feedback);
            else await doVerifyRevision(roomId, live, feedback);
          } catch (err) { taskFail(roomId, live, err?.message ?? err); } finally { roomState(roomId); }
        })();
      }
      return { ok: true, revising: true };
    }

    throw httpish(400, 'unknown action');
  }

  // revisions re-run the same phase with feedback folded in, updating the gate message in place
  async function doPlanRevision(roomId, task, feedback) {
    const room = rooms.getRoom(roomId);
    const agents = agentsOf(room);
    const planner = pick(agents, 'planner');
    const { res } = await agentTurn(roomId, planner,
      [
        `You are ${planner.name}, the team's planner. PERSONA: ${planner.persona}`,
        `The operator rejected your plan. Incorporate EVERY point of the feedback below and produce the revised plan. Markdown, checklist first.`,
        `FEEDBACK:\n${feedback}`,
        `ORIGINAL TASK:\n${task.prompt}`
      ].join('\n'),
      're-planning', 'plan');
    if (!res.ok) return taskFail(roomId, task, res.error);
    const planMsg = rooms.listMessages(roomId).findLast(m => m.artifact?.type === 'plan');
    if (planMsg) {
      rooms.patchArtifactMessage(roomId, planMsg.id, { body: res.text || '(empty response)', status: 'pending', simulated: !!res.simulated, version: (planMsg.artifact.version ?? 1) + 1 });
      send(roomId, { ...planMsg, artifact: { ...planMsg.artifact, body: res.text, status: 'pending', version: planMsg.artifact.version + 1 } });
    }
    task.status = 'awaiting_plan_review'; rooms.setTask(roomId, task); rooms.setBusy(roomId, false);
    sysMsg(roomId, `${planner.name} revised the plan — re-review requested.`, 'gate');
  }

  async function doBuildRevision(roomId, task, feedback) {
    const room = rooms.getRoom(roomId);
    const agents = agentsOf(room);
    const builder = pick(agents, 'builder');
    const ws = task.workspace;
    const { res } = await agentTurn(roomId, builder,
      [
        `You are ${builder.name}, the team's builder. PERSONA: ${builder.persona}`,
        `Transcript:\n${transcript(roomId)}`,
        `The operator requested changes to your build. Apply them now in the working directory.`,
        `FEEDBACK:\n${feedback}`
      ].join('\n'),
      're-building', 'build');
    if (!res.ok) return taskFail(roomId, task, res.error);
    const { stat, diff } = ws ? await workspaceDiff(ws) : { stat: '', diff: '' };
    const truncated = diff.length > 20_000 ? diff.slice(0, 20_000) + '\n… (diff truncated)' : diff;
    const body = [res.text || '(empty response)', ``, `## Diffstat`, '```', stat || '(no changes)', '```', truncated ? `\n## Diff\n\`\`\`\n${truncated}\n\`\`\`` : ''].join('\n');
    const buildMsg = rooms.listMessages(roomId).findLast(m => m.artifact?.type === 'walkthrough');
    if (buildMsg) rooms.patchArtifactMessage(roomId, buildMsg.id, { body, status: 'pending', simulated: !!res.simulated, version: (buildMsg.artifact.version ?? 1) + 1 });
    task.status = 'awaiting_artifact_review'; rooms.setTask(roomId, task); rooms.setBusy(roomId, false);
    sysMsg(roomId, `${builder.name} re-built with your changes — re-review requested.`, 'gate');
  }

  async function doVerifyRevision(roomId, task, feedback) {
    const room = rooms.getRoom(roomId);
    const agents = agentsOf(room);
    const verifier = pick(agents, 'verifier');
    const { res } = await agentTurn(roomId, verifier,
      [
        `You are ${verifier.name}, the team's verifier. PERSONA: ${verifier.persona}`,
        `The operator requested changes to your verification. Re-verify with this feedback in mind. Compact evidence table + PASS/FAIL.`,
        `FEEDBACK:\n${feedback}`
      ].join('\n'),
      're-verifying', 'verification');
    if (!res.ok) return taskFail(roomId, task, res.error);
    const verMsg = rooms.listMessages(roomId).findLast(m => m.artifact?.type === 'verification');
    if (verMsg) rooms.patchArtifactMessage(roomId, verMsg.id, { body: res.text || '(empty response)', status: 'pending', simulated: !!res.simulated, version: (verMsg.artifact.version ?? 1) + 1 });
    task.status = 'awaiting_artifact_review'; rooms.setTask(roomId, task); rooms.setBusy(roomId, false);
    sysMsg(roomId, `${verifier.name} re-verified — re-review requested.`, 'gate');
  }

  return { startTask, decide, isRunning: (roomId) => runningTasks.has(roomId) };
}

function httpish(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}
