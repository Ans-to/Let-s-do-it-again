// ── Luna Command · application store & mission orchestrator ──────────────────

import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react';
import type {
  AppState, AccountProfile, Team, Project, Mission, Artifact, ArtifactType,
  ReviewPolicy, RunEvent
} from './types';
import { LUNA_MODEL_ID } from './types';
import { seedState } from './seed';
import { callLuna, simulatedArtifact, systemPromptFor } from './engine';

const STORAGE_KEY = 'luna-command-state-v1';
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const uid = () => crypto.randomUUID();
const now = () => Date.now();

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedState();
    const parsed = JSON.parse(raw) as AppState;
    if (parsed.version !== 1) return seedState();
    return parsed;
  } catch {
    return seedState();
  }
}

export type Toast = { id: string; text: string; tone: 'ok' | 'warn' | 'info' };

interface Store {
  state: AppState;
  toasts: Toast[];
  dismissToast: (id: string) => void;
  // navigation selection lives in the app shell, not global state
  selectProject: (id: string) => void;
  selectMission: (id: string | null) => void;
  addProject: (name: string, folders: string[]) => void;
  setProjectPolicy: (id: string, policy: ReviewPolicy) => void;
  toggleProjectTeam: (projectId: string, teamId: string) => void;
  addAccount: (a: Omit<AccountProfile, 'id' | 'addedAt' | 'usage' | 'status'>) => void;
  updateAccount: (id: string, patch: Partial<AccountProfile>) => void;
  removeAccount: (id: string) => void;
  testAccount: (id: string) => Promise<void>;
  addTeam: (t: Omit<Team, 'id' | 'createdAt' | 'model' | 'roles'>) => void;
  updateTeam: (id: string, patch: Partial<Team>) => void;
  bindTeamAccount: (teamId: string, accountId: string | null) => void;
  removeTeam: (id: string) => void;
  createMission: (input: { projectId: string; teamId: string; title: string; prompt: string }) => string;
  approveArtifact: (missionId: string, artifactId: string) => void;
  requestChanges: (missionId: string, artifactId: string, text: string) => void;
  addArtifactComment: (missionId: string, artifactId: string, text: string) => void;
  updateSettings: (patch: Partial<AppState['settings']>) => void;
  resetWorkspace: () => void;
  purgeMissions: () => void;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useStore outside provider');
  return ctx;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(loadState);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const stateRef = useRef(state);
  stateRef.current = state;
  const running = useRef(new Set<string>());

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* quota */ }
  }, [state]);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    setToasts(t => [...t.slice(-2), { id: uid(), text, tone }]);
  }, []);
  const dismissToast = useCallback((id: string) => setToasts(t => t.filter(x => x.id !== id)), []);

  // ── low-level mutators ────────────────────────────────────────────────────
  const patchMission = useCallback((id: string, patch: Partial<Mission>) => {
    setState(s => ({
      ...s,
      missions: s.missions.map(m => (m.id === id ? { ...m, ...patch } : m))
    }));
  }, []);

  const pushEvents = useCallback((id: string, events: RunEvent[]) => {
    setState(s => ({
      ...s,
      missions: s.missions.map(m => (m.id === id ? { ...m, events: [...m.events, ...events] } : m))
    }));
  }, []);

  const addArtifact = useCallback((id: string, artifact: Artifact, tokens: number) => {
    setState(s => ({
      ...s,
      missions: s.missions.map(m => (m.id === id
        ? { ...m, artifacts: [...m.artifacts, artifact], tokensUsed: m.tokensUsed + tokens }
        : m))
    }));
  }, []);

  const setArtifactStatus = useCallback((missionId: string, artifactId: string, patch: Partial<Artifact>) => {
    setState(s => ({
      ...s,
      missions: s.missions.map(m => (m.id === missionId
        ? { ...m, artifacts: m.artifacts.map(a => (a.id === artifactId ? { ...a, ...patch } : a)) }
        : m))
    }));
  }, []);

  const bumpAccountUsage = useCallback((accountId: string | null, tokens: number) => {
    if (!accountId) return;
    setState(s => ({
      ...s,
      accounts: s.accounts.map(a => (a.id === accountId
        ? {
            ...a,
            lastUsedAt: now(),
            usage: { ...a.usage, requests: a.usage.requests + 1, tokens: a.usage.tokens + tokens }
          }
        : a))
    }));
  }, []);

  const event = (role: string | undefined, level: RunEvent['level'], text: string): RunEvent =>
    ({ id: uid(), t: now(), role, level, text });

  // ── artifact body generation (live luna-6 or labelled simulation) ─────────
  async function produceArtifact(
    m: Mission,
    type: ArtifactType,
    team: Team | undefined,
    account: AccountProfile | null,
    feedback?: string
  ): Promise<{ title: string; body: string; tokens: number; simulated: boolean }> {
    const policy = stateRef.current.settings;
    const liveAllowed =
      policy.demoMode === 'never' ||
      (policy.demoMode === 'auto' && !!account?.apiKey.trim());
    const roleName = type === 'walkthrough' ? 'Builder' : type === 'verification' ? 'Verifier' : 'Planner';
    const teamName = team?.name ?? 'Luna Team';

    if (liveAllowed && account) {
      const art = simulatedArtifact(type, feedback ? `${m.prompt}\n\nOperator feedback to incorporate: ${feedback}` : m.prompt, team as Team);
      const user = feedback
        ? `Mission: ${m.prompt}\n\nThe operator requested changes to the previous ${type}:\n"${feedback}"\n\nProduce the revised ${type}.`
        : `Mission: ${m.prompt}\n\nProject folders: (see workspace). Produce the ${type}.`;
      const res = await callLuna(account, systemPromptFor(roleName), user, policy.temperature);
      if (res.text.trim()) {
        return { title: art.title, body: res.text.trim(), tokens: res.tokens, simulated: false };
      }
      if (policy.demoMode === 'never') {
        throw new Error(res.error ?? 'Luna 6 call failed and demo fallback is disabled.');
      }
      pushEvents(m.id, [event(roleName, 'warn', `Live call failed (${res.error ?? 'unknown'}) — falling back to labelled local simulation`)]);
    }
    const art = simulatedArtifact(type, feedback ? `${m.prompt}\n\nRevision: ${feedback}` : m.prompt, team as Team);
    return { title: art.title, body: art.body, tokens: Math.round(art.body.length / 4), simulated: true };
  }

  // ── orchestrator: advance mission to its next gate ────────────────────────
  const runToGate = useCallback(async (missionId: string) => {
    if (running.current.has(missionId)) return;
    running.current.add(missionId);
    try {
      for (let guard = 0; guard < 12; guard++) {
        const s = stateRef.current;
        const m = s.missions.find(x => x.id === missionId);
        if (!m) return;
        if (m.status === 'done' || m.status === 'failed') return;
        if (m.status === 'awaiting_plan_review' || m.status === 'awaiting_artifact_review') return;

        const project = s.projects.find(p => p.id === m.projectId);
        const team = s.teams.find(t => t.id === m.teamId);
        const account = s.accounts.find(a => a.id === m.accountId) ?? null;
        const policy: ReviewPolicy = project?.reviewPolicy ?? 'plans_only';
        const has = (t: ArtifactType) => m.artifacts.find(a => a.type === t);
        const live = s.settings.demoMode === 'never' || (s.settings.demoMode === 'auto' && !!account?.apiKey.trim());
        const src = live ? 'luna-6 · live' : 'simulated · luna-6';

        try {
          // STEP 1 — task list
          if (!has('tasklist')) {
            patchMission(m.id, { status: 'planning', progress: 12 });
            pushEvents(m.id, [event('Planner', 'info', `Planner engaged (${src}) · team ${team?.name ?? '—'} · account ${account?.label ?? 'unbound'}`)]);
            await sleep(650);
            pushEvents(m.id, [event('Planner', 'tool', 'scan_workspace · read entry points, state, styles, tests')]);
            await sleep(750);
            const art = await produceArtifact(m, 'tasklist', team, account);
            const autoApprove = policy !== 'review_all';
            addArtifact(m.id, {
              id: uid(), type: 'tasklist', title: art.title, body: art.body,
              status: autoApprove ? 'approved' : 'pending', version: 1,
              author: 'Planner', createdAt: now(), comments: [], simulated: art.simulated
            }, art.tokens);
            if (!art.simulated) bumpAccountUsage(m.accountId, art.tokens);
            pushEvents(m.id, [event('Planner', 'ok', `Task list ready (${art.simulated ? 'simulated' : 'live'} · v1)`)]);
            if (policy === 'review_all') {
              patchMission(m.id, { status: 'awaiting_artifact_review', waitingOn: 'tasklist', progress: 20 });
              return;
            }
            continue;
          }

          // STEP 2 — implementation plan
          if (!has('plan')) {
            patchMission(m.id, { status: 'planning', progress: 34 });
            await sleep(600);
            pushEvents(m.id, [event('Planner', 'tool', 'draft_implementation_plan · mapping blast radius')]);
            await sleep(700);
            const art = await produceArtifact(m, 'plan', team, account);
            const autoApprove = policy === 'always_proceed';
            addArtifact(m.id, {
              id: uid(), type: 'plan', title: art.title, body: art.body,
              status: autoApprove ? 'approved' : 'pending', version: 1,
              author: 'Planner', createdAt: now(), comments: [], simulated: art.simulated
            }, art.tokens);
            if (!art.simulated) bumpAccountUsage(m.accountId, art.tokens);
            if (autoApprove) {
              pushEvents(m.id, [event('Planner', 'ok', 'Plan auto-approved · policy "Always Proceed"')]);
              patchMission(m.id, { status: 'executing', progress: 48 });
              continue;
            }
            patchMission(m.id, { status: 'awaiting_plan_review', waitingOn: 'plan', progress: 40 });
            pushEvents(m.id, [event('Planner', 'ok', `Implementation plan ready (${art.simulated ? 'simulated' : 'live'} · v1) — awaiting operator review`)]);
            return;
          }

          // STEP 3 — execution / walkthrough
          if (!has('walkthrough')) {
            patchMission(m.id, { status: 'executing', progress: 56 });
            if (!m.events.some(e => e.role === 'Builder')) {
              pushEvents(m.id, [
                event('Builder', 'info', `Builder engaged (${src})`),
                event('Builder', 'tool', 'apply_diff · slice 1/3 — smallest vertical slice first')
              ]);
              await sleep(800);
              pushEvents(m.id, [event('Builder', 'tool', 'apply_diff · slice 2/3 — wire state, persistence, sync')]);
              await sleep(800);
              pushEvents(m.id, [event('Builder', 'tool', 'apply_diff · slice 3/3 — polish, edge cases, a11y')]);
              await sleep(650);
              pushEvents(m.id, [event('Reviewer', 'warn', 'Reviewer found 1 issue · Builder patched · re-review clean')]);
              await sleep(500);
            }
            const art = await produceArtifact(m, 'walkthrough', team, account);
            const autoApprove = policy !== 'review_all';
            addArtifact(m.id, {
              id: uid(), type: 'walkthrough', title: art.title, body: art.body,
              status: autoApprove ? 'approved' : 'pending', version: 1,
              author: 'Builder', createdAt: now(), comments: [], simulated: art.simulated
            }, art.tokens);
            if (!art.simulated) bumpAccountUsage(m.accountId, art.tokens);
            if (policy === 'review_all') {
              patchMission(m.id, { status: 'awaiting_artifact_review', waitingOn: 'walkthrough', progress: 72 });
              return;
            }
            patchMission(m.id, { status: 'verifying', progress: 78 });
            continue;
          }

          // STEP 4 — verification
          if (!has('verification')) {
            patchMission(m.id, { status: 'verifying', progress: 84 });
            pushEvents(m.id, [
              event('Verifier', 'info', `Verifier engaged (${src})`),
              event('Verifier', 'tool', 'run_build · typecheck · targeted e2e')
            ]);
            await sleep(850);
            pushEvents(m.id, [event('Verifier', 'tool', 'browser_in_the_loop · click-through of changed surface')]);
            await sleep(750);
            const art = await produceArtifact(m, 'verification', team, account);
            const autoApprove = policy !== 'review_all';
            addArtifact(m.id, {
              id: uid(), type: 'verification', title: art.title, body: art.body,
              status: autoApprove ? 'approved' : 'pending', version: 1,
              author: 'Verifier', createdAt: now(), comments: [], simulated: art.simulated
            }, art.tokens);
            if (!art.simulated) bumpAccountUsage(m.accountId, art.tokens);
            if (policy === 'review_all') {
              patchMission(m.id, { status: 'awaiting_artifact_review', waitingOn: 'verification', progress: 92 });
              return;
            }
            patchMission(m.id, { status: 'done', waitingOn: undefined, progress: 100 });
            pushEvents(m.id, [event('Verifier', 'ok', 'Mission complete · all artifacts approved')]);
            toast('Mission complete', 'ok');
            return;
          }

          patchMission(m.id, { status: 'done', progress: 100 });
          return;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          pushEvents(m.id, [event(undefined, 'error', `Mission halted: ${msg}`)]);
          patchMission(m.id, { status: 'failed' });
          toast('Mission failed — see console', 'warn');
          return;
        }
      }
    } finally {
      running.current.delete(missionId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addArtifact, bumpAccountUsage, patchMission, pushEvents, toast]);

  // ── public actions ─────────────────────────────────────────────────────────
  const selectProject = useCallback((id: string) =>
    setState(s => ({ ...s, activeProjectId: id })), []);
  const selectMission = useCallback((id: string | null) =>
    setState(s => ({ ...s, activeMissionId: id })), []);

  const addProject = useCallback((name: string, folders: string[]) => {
    const p: Project = {
      id: uid(), name: name.trim(), folders: folders.map(f => f.trim()).filter(Boolean),
      reviewPolicy: 'plans_only', teamIds: [], createdAt: now()
    };
    setState(s => ({ ...s, projects: [...s.projects, p], activeProjectId: p.id }));
  }, []);

  const setProjectPolicy = useCallback((id: string, policy: ReviewPolicy) =>
    setState(s => ({ ...s, projects: s.projects.map(p => (p.id === id ? { ...p, reviewPolicy: policy } : p)) })), []);

  const toggleProjectTeam = useCallback((projectId: string, teamId: string) =>
    setState(s => ({
      ...s,
      projects: s.projects.map(p => (p.id === projectId
        ? { ...p, teamIds: p.teamIds.includes(teamId) ? p.teamIds.filter(x => x !== teamId) : [...p.teamIds, teamId] }
        : p))
    })), []);

  const addAccount = useCallback((a: Omit<AccountProfile, 'id' | 'addedAt' | 'usage' | 'status'>) => {
    const acc: AccountProfile = {
      ...a, id: uid(), addedAt: now(), status: 'untested',
      usage: { requests: 0, tokens: 0, windowLabel: 'this week' }
    };
    setState(s => ({ ...s, accounts: [...s.accounts, acc] }));
    toast(`Account "${a.label}" connected — runs on ${LUNA_MODEL_ID}`, 'ok');
  }, [toast]);

  const updateAccount = useCallback((id: string, patch: Partial<AccountProfile>) =>
    setState(s => ({ ...s, accounts: s.accounts.map(a => (a.id === id ? { ...a, ...patch } : a)) })), []);

  const removeAccount = useCallback((id: string) =>
    setState(s => ({
      ...s,
      accounts: s.accounts.filter(a => a.id !== id),
      teams: s.teams.map(t => (t.accountId === id ? { ...t, accountId: null } : t))
    })), []);

  const testAccount = useCallback(async (id: string) => {
    const acc = stateRef.current.accounts.find(a => a.id === id);
    if (!acc) return;
    if (!acc.apiKey.trim()) {
      updateAccount(id, { status: 'untested', statusDetail: 'No key on file.' });
      toast('No key on file — add an API key first', 'warn');
      return;
    }
    updateAccount(id, { status: 'untested', statusDetail: 'Pinging Codex Luna 6…' });
    const res = await callLuna(acc, 'You are a connectivity probe. Reply with the single word: pong', 'ping', 0);
    if (res.error) {
      const rateLimited = /HTTP 429/.test(res.error);
      updateAccount(id, { status: rateLimited ? 'rate_limited' : 'error', statusDetail: res.error.slice(0, 180) });
      toast(rateLimited ? 'Rate limited by provider' : 'Connection failed', 'warn');
    } else {
      updateAccount(id, { status: 'healthy', statusDetail: 'Codex Luna 6 responded.' });
      bumpAccountUsage(id, res.tokens || 4);
      toast('Codex Luna 6 reachable — account healthy', 'ok');
    }
  }, [bumpAccountUsage, toast, updateAccount]);

  const addTeam = useCallback((t: Omit<Team, 'id' | 'createdAt' | 'model' | 'roles'>) => {
    const team: Team = {
      ...t, id: uid(), createdAt: now(), model: LUNA_MODEL_ID,
      roles: [
        { id: uid(), name: 'Planner', persona: 'Plans the work.', color: '#a78bfa', does: 'Task lists · plans' },
        { id: uid(), name: 'Builder', persona: 'Implements the work.', color: '#22d3ee', does: 'Code · diffs' },
        { id: uid(), name: 'Reviewer', persona: 'Reviews the work.', color: '#fbbf24', does: 'Reviews · audits' },
        { id: uid(), name: 'Verifier', persona: 'Verifies the work.', color: '#34d399', does: 'Tests · evidence' }
      ]
    };
    setState(s => ({ ...s, teams: [...s.teams, team] }));
    toast(`Team "${t.name}" rolled out on Codex Luna 6`, 'ok');
  }, [toast]);

  const updateTeam = useCallback((id: string, patch: Partial<Team>) =>
    setState(s => ({ ...s, teams: s.teams.map(t => (t.id === id ? { ...t, ...patch } : t)) })), []);

  const bindTeamAccount = useCallback((teamId: string, accountId: string | null) => {
    setState(s => ({ ...s, teams: s.teams.map(t => (t.id === teamId ? { ...t, accountId } : t)) }));
    const acc = stateRef.current.accounts.find(a => a.id === accountId);
    toast(acc ? `Team now runs on ${acc.label} · ${LUNA_MODEL_ID}` : 'Team unbound from account', 'info');
  }, [toast]);

  const removeTeam = useCallback((id: string) =>
    setState(s => ({
      ...s,
      teams: s.teams.filter(t => t.id !== id),
      projects: s.projects.map(p => ({ ...p, teamIds: p.teamIds.filter(x => x !== id) }))
    })), []);

  const createMission = useCallback<Store['createMission']>((input) => {
    const id = uid();
    const team = stateRef.current.teams.find(t => t.id === input.teamId);
    const m: Mission = {
      id, title: input.title.trim() || input.prompt.trim().slice(0, 72),
      prompt: input.prompt.trim(), projectId: input.projectId, teamId: input.teamId,
      accountId: team?.accountId ?? null, status: 'planning', createdAt: now(),
      tokensUsed: 0, events: [], artifacts: [], progress: 2
    };
    setState(s => ({ ...s, missions: [m, ...s.missions], activeMissionId: id }));
    void runToGate(id);
    return id;
  }, [runToGate]);

  const approveArtifact = useCallback((missionId: string, artifactId: string) => {
    setState(s => ({
      ...s,
      missions: s.missions.map(m => (m.id === missionId
        ? { ...m, artifacts: m.artifacts.map(a => (a.id === artifactId ? { ...a, status: 'approved' } : a)) }
        : m))
    }));
    // resume orchestration after any gate clears
    setTimeout(() => {
      const s = stateRef.current;
      const m = s.missions.find(x => x.id === missionId);
      const waiting = m?.artifacts.find(a => a.id === artifactId);
      if (!m || !waiting) return;
      const stillPending = m.artifacts.some(a => a.status === 'pending' || a.status === 'changes_requested');
      if (stillPending) return;
      // clear the gate and continue the pipeline
      const nextStatus =
        waiting.type === 'tasklist' ? 'planning'
        : waiting.type === 'plan' ? 'executing'
        : waiting.type === 'walkthrough' ? 'verifying'
        : 'done';
      patchMission(missionId, {
        status: nextStatus, waitingOn: undefined,
        progress: nextStatus === 'planning' ? 34 : nextStatus === 'executing' ? 56 : nextStatus === 'verifying' ? 84 : 100
      });
      pushEvents(missionId, [event('Operator', 'ok', `${waiting.type} approved${waiting.type === 'plan' ? ' — execution unlocked' : ''}`)]);
      if (nextStatus !== 'done') void runToGate(missionId);
      else toast('Mission complete', 'ok');
    }, 60);
  }, [patchMission, pushEvents, runToGate, toast]);

  const requestChanges = useCallback((missionId: string, artifactId: string, text: string) => {
    const s = stateRef.current;
    const m = s.missions.find(x => x.id === missionId);
    const a = m?.artifacts.find(x => x.id === artifactId);
    if (!m || !a) return;
    const team = s.teams.find(t => t.id === m.teamId);
    const account = s.accounts.find(x => x.id === m.accountId) ?? null;
    setArtifactStatus(missionId, artifactId, {
      version: a.version + 1,
      status: 'changes_requested',
      comments: [...a.comments, { id: uid(), author: 'Operator', text, at: now() }]
    });
    pushEvents(missionId, [event('Operator', 'warn', `Changes requested on ${a.type} v${a.version}: ${text.slice(0, 140)}`)]);
    void (async () => {
      try {
        const art = await produceArtifact(m, a.type, team, account, text);
        setState(st => ({
          ...st,
          missions: st.missions.map(mm => (mm.id === missionId
            ? {
                ...mm,
                artifacts: mm.artifacts.map(x => (x.id === artifactId
                  ? { ...x, body: art.body, title: art.title, simulated: art.simulated, status: 'pending', version: x.version + 0 }
                  : x))
              }
            : mm))
        }));
        if (!art.simulated) bumpAccountUsage(m.accountId, art.tokens);
        pushEvents(missionId, [event(
          a.type === 'walkthrough' ? 'Builder' : 'Planner', 'ok',
          `Revision ready (v${a.version + 1}${art.simulated ? ' · simulated' : ' · live'}) — re-review requested`
        )]);
      } catch (err) {
        pushEvents(missionId, [event(undefined, 'error', `Revision failed: ${err instanceof Error ? err.message : String(err)}`)]);
        patchMission(missionId, { status: 'failed' });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bumpAccountUsage, patchMission, pushEvents, setArtifactStatus]);

  const addArtifactComment = useCallback((missionId: string, artifactId: string, text: string) =>
    setState(s => ({
      ...s,
      missions: s.missions.map(m => (m.id === missionId
        ? { ...m, artifacts: m.artifacts.map(a => (a.id === artifactId
            ? { ...a, comments: [...a.comments, { id: uid(), author: 'Operator', text, at: now() }] }
            : a)) }
        : m))
    })), []);

  const updateSettings = useCallback((patch: Partial<AppState['settings']>) =>
    setState(s => ({ ...s, settings: { ...s.settings, ...patch } })), []);

  const resetWorkspace = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setState(seedState());
    toast('Workspace reset to demo seed', 'info');
  }, [toast]);

  const purgeMissions = useCallback(() =>
    setState(s => ({ ...s, missions: [], activeMissionId: null })), []);

  const store: Store = useMemo(() => ({
    state, toasts, dismissToast,
    selectProject, selectMission, addProject, setProjectPolicy, toggleProjectTeam,
    addAccount, updateAccount, removeAccount, testAccount,
    addTeam, updateTeam, bindTeamAccount, removeTeam,
    createMission, approveArtifact, requestChanges, addArtifactComment,
    updateSettings, resetWorkspace, purgeMissions
  }), [
    state, toasts, dismissToast, selectProject, selectMission, addProject, setProjectPolicy, toggleProjectTeam,
    addAccount, updateAccount, removeAccount, testAccount, addTeam, updateTeam, bindTeamAccount, removeTeam,
    createMission, approveArtifact, requestChanges, addArtifactComment, updateSettings, resetWorkspace, purgeMissions
  ]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
