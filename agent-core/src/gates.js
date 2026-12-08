// agent-core · mission orchestration — Codex phases behind human-in-the-loop artifact gates
import path from 'node:path';
import { config } from './config.js';
import { runCodexPhase, provisionWorkspace, workspaceDiff } from './codex.js';
import { randomUUID } from 'node:crypto';

export function createOrchestrator(store, broadcast) {
  const running = new Map();

  const emit = async (missionId, role, level, text) => {
    const ev = await store.emit(missionId, { role, level, text });
    broadcast?.(missionId, { type: 'event', event: ev });
    return ev;
  };

  const accountFor = (m) => config.accounts.find(a => a.id === m.accountId) ?? null;

  function planPrompt(m, feedback) {
    return [
      'You are the Planner inside Luna Command, acting on a project mission.',
      'Produce ONLY a markdown implementation plan for this mission. Do NOT modify files yet.',
      'Start with a short task checklist (- [ ] items), then approach, file-level changes, risks, and a verification strategy.',
      '',
      `MISSION: ${m.prompt}`,
      feedback ? `\nTHE OPERATOR REJECTED THE PREVIOUS PLAN. Their feedback — incorporate every point:\n${feedback}` : ''
    ].join('\n');
  }
  function buildPrompt(m, plan) {
    return [
      'You are the Builder inside Luna Command. Execute the approved plan against the repository in the working directory.',
      'Make the smallest coherent set of changes. Then list exactly what you changed and why.',
      '',
      `MISSION: ${m.prompt}`,
      '',
      'APPROVED PLAN:',
      plan?.body ?? '(plan unavailable)'
    ].join('\n');
  }
  function verifyPrompt(m, plan) {
    return [
      'You are the Verifier inside Luna Command. Verify the changes in the working directory:',
      'run the build, typecheck, lint and the most relevant tests you can find; inspect the diff for regressions.',
      'Report a markdown verification report with a results table and an explicit PASS/FAIL verdict.',
      '',
      `MISSION: ${m.prompt}`,
      '',
      'PLAN THAT WAS BUILT:',
      plan?.body ?? '(plan unavailable)'
    ].join('\n');
  }

  const artifactGate = (m, policy) => policy !== 'always_proceed';

  async function runPhase(missionId, phase, feedback) {
    const m = store.get(missionId);
    if (!m) return;
    const account = accountFor(m);
    const ws = m.workspace ? { dir: m.workspace, ephemeral: false } : await provisionWorkspace(path.join(config.dataDir), config.workspaceRoot, missionId);
    if (!m.workspace) await store.patch(missionId, { workspace: ws.dir });

    const plan = m.artifacts.find(a => a.type === 'plan');
    const policy = m.policy;

    const common = {
      account, cwd: ws.dir,
      onEvent: (role, level, text) => void emit(missionId, role, level, text)
    };

    if (phase === 'plan') {
      await store.patch(missionId, { status: 'planning', progress: 12 });
      await emit(missionId, 'Planner', 'info', `Planner engaged · ${config.mode.toUpperCase()} mode · ${config.model} · account ${account?.label ?? 'unbound'}`);
      const res = await runCodexPhase({ ...common, prompt: planPrompt(m, feedback) });
      if (!res.ok) return fail(missionId, res.error);
      const auto = policy === 'always_proceed';
      const artifact = await store.addArtifact(missionId, {
        type: 'plan', title: `Implementation plan — ${m.title}`, body: res.text || '(empty codex response)',
        author: 'Planner', status: auto ? 'approved' : 'pending', simulated: !!res.simulated
      });
      await addTokens(missionId, res.tokens);
      await checkTaskItem(missionId, 0);
      if (auto) { await emit(missionId, 'Planner', 'ok', 'Plan auto-approved · policy Always Proceed'); return runPhase(missionId, 'execute'); }
      await store.patch(missionId, { status: 'awaiting_plan_review', waitingOn: 'plan', progress: 40 });
      await emit(missionId, 'Planner', 'ok', 'Plan ready — holding at the gate for operator approval');
      return artifact;
    }

    if (phase === 'execute') {
      await store.patch(missionId, { status: 'executing', progress: 52 });
      await emit(missionId, 'Builder', 'info', `Builder engaged · ${config.mode.toUpperCase()} mode · ${config.model}`);
      const res = await runCodexPhase({ ...common, prompt: buildPrompt(m, plan) });
      if (!res.ok) return fail(missionId, res.error);
      const { stat, diff } = await workspaceDiff(ws.dir);
      const truncated = diff.length > 24_000 ? diff.slice(0, 24_000) + '\n… (diff truncated)' : diff;
      const body = [
        `## Build summary`, ``, res.text || '(empty codex response)',
        ``, `## Diffstat`, '```', stat || '(no tracked file changes detected)', '```',
        truncated ? `\n## Diff (working tree vs HEAD)\n\`\`\`\n${truncated}\n\`\`\`` : ''
      ].join('\n');
      const gate = policy === 'review_all';
      const artifact = await store.addArtifact(missionId, {
        type: 'walkthrough', title: `Walkthrough — ${m.title}`, body,
        author: 'Builder', status: gate ? 'pending' : 'approved', simulated: !!res.simulated
      });
      await addTokens(missionId, res.tokens);
      await checkTaskItem(missionId, 1);
      if (gate) {
        await store.patch(missionId, { status: 'awaiting_artifact_review', waitingOn: 'walkthrough', progress: 74 });
        await emit(missionId, 'Builder', 'ok', 'Build complete — holding walkthrough for review');
        return artifact;
      }
      return runPhase(missionId, 'verify');
    }

    if (phase === 'verify') {
      await store.patch(missionId, { status: 'verifying', progress: 84 });
      await emit(missionId, 'Verifier', 'info', `Verifier engaged · ${config.mode.toUpperCase()} mode · ${config.model}`);
      const res = await runCodexPhase({ ...common, prompt: verifyPrompt(m, plan) });
      if (!res.ok) return fail(missionId, res.error);
      const gate = policy === 'review_all';
      const artifact = await store.addArtifact(missionId, {
        type: 'verification', title: `Verification report — ${m.title}`, body: res.text || '(empty codex response)',
        author: 'Verifier', status: gate ? 'pending' : 'approved', simulated: !!res.simulated
      });
      await addTokens(missionId, res.tokens);
      await checkTaskItem(missionId, 2);
      if (gate) {
        await store.patch(missionId, { status: 'awaiting_artifact_review', waitingOn: 'verification', progress: 92 });
        await emit(missionId, 'Verifier', 'ok', 'Verification ready — holding report for review');
        return artifact;
      }
      await store.patch(missionId, { status: 'done', waitingOn: undefined, progress: 100 });
      await emit(missionId, 'Verifier', 'ok', 'Mission complete · evidence attached');
      return artifact;
    }
  }

  async function fail(missionId, error) {
    await store.patch(missionId, { status: 'failed', error: String(error ?? 'unknown error'), waitingOn: undefined });
    await emit(missionId, null, 'error', `Mission halted — ${error ?? 'unknown error'}`);
  }

  async function addTokens(missionId, tokens) {
    if (!tokens) return;
    const m = store.get(missionId);
    await store.patch(missionId, { tokensUsed: (m?.tokensUsed ?? 0) + tokens });
  }

  async function checkTaskItem(missionId, index) {
    const m = store.get(missionId);
    const brief = m?.artifacts.find(a => a.type === 'tasklist');
    if (!brief) return;
    const lines = brief.body.split('\n');
    const items = lines.filter(l => l.startsWith('- [ ]') || l.startsWith('- [x]'));
    if (items[index]) {
      let seen = -1;
      const updated = lines.map(l => {
        if (l.startsWith('- [ ]') || l.startsWith('- [x]')) {
          seen++;
          if (seen === index) return l.replace('- [ ]', '- [x]');
        }
        return l;
      });
      await store.patchArtifact(missionId, brief.id, { body: updated.join('\n') });
    }
  }

  async function kickoff(missionId) {
    if (running.has(missionId)) return running.get(missionId);
    const p = (async () => {
      const m = store.get(missionId);
      if (!m) return;
      try {
        await store.addArtifact(missionId, {
          type: 'tasklist',
          title: `Mission brief — ${m.title}`,
          body: [`Mission: ${m.prompt}`, '', '- [ ] Plan (Codex Luna 6 planner — no changes yet)', '- [ ] Build (implement the approved plan)', '- [ ] Verify (build · tests · diff inspection)', '', '_Checked off by the orchestrator as phases complete._'].join('\n'),
          author: 'Planner', status: 'approved', simulated: false
        });
        await runPhase(missionId, 'plan');
      } catch (err) {
        await fail(missionId, err?.message ?? err);
      } finally {
        running.delete(missionId);
        broadcast?.(missionId, { type: 'state' });
      }
    })();
    running.set(missionId, p);
    return p;
  }

  async function decide(missionId, artifactId, action, text) {
    const m = store.get(missionId);
    if (!m) throw httpError(404, 'mission not found');
    const artifact = m.artifacts.find(a => a.id === artifactId);
    if (!artifact) throw httpError(404, 'artifact not found');

    if (action === 'comment') {
      await store.addArtifactComment(missionId, artifactId, 'Operator', String(text ?? '').slice(0, 4000));
      return { ok: true };
    }

    const waiting = artifact.status === 'pending' || artifact.status === 'changes_requested';
    if (action === 'approve') {
      await store.patchArtifact(missionId, artifactId, { status: 'approved' });
      await emit(missionId, 'Operator', 'ok', `${artifact.type} approved by operator`);
      const next = artifact.type === 'plan' ? 'execute' : artifact.type === 'walkthrough' ? 'verify' : null;
      if (next) {
        await store.patch(missionId, { waitingOn: undefined });
        void kickoffPhase(missionId, next);
      } else if (artifact.type === 'verification') {
        await store.patch(missionId, { status: 'done', waitingOn: undefined, progress: 100 });
        await emit(missionId, 'Verifier', 'ok', 'Mission complete — operator signed off verification');
        broadcast?.(missionId, { type: 'state' });
      }
      return { ok: true };
    }

    if (action === 'changes') {
      if (!String(text ?? '').trim()) throw httpError(400, 'feedback text is required for changes');
      const newVersion = artifact.version + 1;
      await store.addArtifactComment(missionId, artifactId, 'Operator', `Changes requested (v${newVersion}): ${String(text).slice(0, 4000)}`);
      await store.patchArtifact(missionId, artifactId, { status: 'changes_requested', version: newVersion });
      await emit(missionId, 'Operator', 'warn', `Changes requested on ${artifact.type} — revising (v${newVersion})`);
      const phase = artifact.type === 'plan' ? 'plan' : artifact.type === 'walkthrough' ? 'execute' : 'verify';
      // revise in-place: same phase, with operator feedback folded in
      void (async () => {
        try {
          await revisePhase(missionId, artifact, phase, String(text));
        } catch (err) {
          await fail(missionId, err?.message ?? err);
        } finally {
          broadcast?.(missionId, { type: 'state' });
        }
      })();
      return { ok: true, revising: true };
    }

    throw httpError(400, 'unknown action');
  }

  async function revisePhase(missionId, artifact, phase, feedback) {
    const m = store.get(missionId);
    const account = accountFor(m);
    const ws = { dir: m.workspace ?? config.dataDir };
    const plan = m.artifacts.find(a => a.type === 'plan');
    const common = {
      account, cwd: ws.dir,
      onEvent: (role, level, text) => void emit(missionId, role, level, text)
    };
    const res = phase === 'plan'
      ? await runCodexPhase({ ...common, prompt: planPrompt(m, feedback) })
      : phase === 'execute'
        ? await runCodexPhase({ ...common, prompt: buildPrompt({ ...m, prompt: m.prompt + '\n\nOPERATOR FEEDBACK TO APPLY:\n' + feedback }, plan) })
        : await runCodexPhase({ ...common, prompt: verifyPrompt({ ...m, prompt: m.prompt + '\n\nOPERATOR FEEDBACK TO APPLY:\n' + feedback }, plan) });
    if (!res.ok) return fail(missionId, res.error);
    let body = res.text || '(empty codex response)';
    if (phase === 'execute') {
      const { stat, diff } = await workspaceDiff(ws.dir);
      const truncated = diff.length > 24_000 ? diff.slice(0, 24_000) + '\n… (diff truncated)' : diff;
      body = [`## Build summary`, ``, res.text || '(empty codex response)', ``, `## Diffstat`, '```', stat || '(no tracked file changes)', '```', truncated ? `\n## Diff\n\`\`\`\n${truncated}\n\`\`\`` : ''].join('\n');
    }
    await store.patchArtifact(missionId, artifact.id, { body, simulated: !!res.simulated, status: 'pending' });
    await addTokens(missionId, res.tokens);
    await emit(missionId, phase === 'execute' ? 'Builder' : phase === 'verify' ? 'Verifier' : 'Planner', 'ok', `Revision v${artifact.version} ready — re-review requested`);
  }

  function kickoffPhase(missionId, phase) {
    if (running.has(missionId + ':' + phase)) return;
    const p = runPhase(missionId, phase)
      .catch(err => fail(missionId, err?.message ?? err))
      .finally(() => { running.delete(missionId + ':' + phase); broadcast?.(missionId, { type: 'state' }); });
    running.set(missionId + ':' + phase, p);
    return p;
  }

  return { kickoff, decide, isRunning: (id) => running.has(id) };
}

export function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}
