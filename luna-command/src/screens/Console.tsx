import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { Icons } from '../components/icons';
import { timeAgo } from './Dashboard';
import { LUNA_MODEL_ID } from '../types';

const ART_ICON: Record<string, string> = { tasklist: '☑', plan: '🗺', walkthrough: '🛠', verification: '🛡' };

const fmtTime = (t: number) => new Date(t).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function Console({
  missionId, onBack, onOpenArtifact, presetTeamId
}: { missionId: string | null; onBack: () => void; onOpenArtifact: (missionId: string, artifactId: string) => void; presetTeamId?: string | null }) {
  const { state, createMission, approveArtifact, selectMission } = useStore();
  const [projectId, setProjectId] = useState(state.activeProjectId ?? state.projects[0]?.id ?? '');
  const [teamId, setTeamId] = useState(presetTeamId ?? '');
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const consoleRef = useRef<HTMLDivElement>(null);

  const mission = state.missions.find(m => m.id === missionId) ?? null;
  const selectedProject = state.projects.find(p => p.id === projectId) ?? state.projects[0];
  const teamOptions = useMemo(() => {
    if (selectedProject && selectedProject.teamIds.length) {
      const inProject = state.teams.filter(t => selectedProject.teamIds.includes(t.id));
      return inProject.length ? inProject : state.teams;
    }
    return state.teams;
  }, [selectedProject, state.teams]);

  useEffect(() => {
    if (presetTeamId && teamOptions.some(t => t.id === presetTeamId)) { setTeamId(presetTeamId); return; }
    setTeamId(prev => teamOptions.some(t => t.id === prev) ? prev : (teamOptions[0]?.id ?? ''));
  }, [teamOptions, presetTeamId]);
  useEffect(() => {
    if (consoleRef.current) consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
  }, [mission?.events.length, mission?.status]);

  const team = state.teams.find(t => t.id === teamId);
  const teamAccount = team ? state.accounts.find(a => a.id === team.accountId) ?? null : null;
  const live = !!teamAccount?.apiKey.trim();

  const launch = () => {
    if (!selectedProject || !teamId || !prompt.trim()) return;
    createMission({ projectId: selectedProject.id, teamId, title: title.trim() || prompt.trim().slice(0, 72), prompt: prompt.trim() });
    setTitle(''); setPrompt('');
  };

  const pendingArtifact = mission?.artifacts.find(a => a.status === 'pending' || a.status === 'changes_requested') ?? null;
  const gate = mission && (mission.status === 'awaiting_plan_review' || mission.status === 'awaiting_artifact_review') ? pendingArtifact : null;
  const running = mission && !['done', 'failed', 'awaiting_plan_review', 'awaiting_artifact_review'].includes(mission.status);

  const composer = (
    <section className="panel" aria-label="Launch a mission">
      <div className="panel-header"><span className="panel-title"><span className="tick" style={{ background: 'var(--violet-2)', boxShadow: '0 0 8px var(--violet-2)' }} /> Launch a mission</span></div>

      <div className="form-row">
        <div className="field">
          <label className="label" htmlFor="prj">Project</label>
          <select id="prj" className="select" value={selectedProject?.id ?? ''} onChange={e => setProjectId(e.target.value)}>
            {state.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="tm">Team</label>
          <select id="tm" className="select" value={teamId} onChange={e => setTeamId(e.target.value)}>
            {teamOptions.map(t => <option key={t.id} value={t.id}>{t.name} · {t.callsign}</option>)}
          </select>
        </div>
      </div>

      <div className="field">
        <label className="label" htmlFor="ttl">Mission title <span style={{ color: 'var(--text-3)' }}>(optional)</span></label>
        <input id="ttl" className="input" placeholder="Ship the onboarding checklist" value={title} onChange={e => setTitle(e.target.value)} />
      </div>

      <div className="field">
        <label className="label" htmlFor="prm">Mission brief — describe the outcome, not the keystrokes</label>
        <textarea id="prm" className="textarea" placeholder="e.g. Add a dark-mode toggle to Settings that respects prefers-color-scheme, persists the choice, and syncs across tabs." value={prompt} onChange={e => setPrompt(e.target.value)} />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <span className="model-pill" style={{ fontSize: 10, padding: '4px 10px' }}>{LUNA_MODEL_ID} · codex</span>
        {teamAccount
          ? <span className="chip cyan">{teamAccount.label}{live ? '' : ' · SIMULATED (no key)'}</span>
          : <span className="chip red">No account bound — simulated run</span>}
        {selectedProject && <span className="chip amber">policy: {selectedProject.reviewPolicy.replace('_', ' ')}</span>}
      </div>

      <button className="btn btn-primary btn-block" onClick={launch} disabled={!prompt.trim() || !teamId || !selectedProject}>
        <Icons.rocket /> Dispatch to {team?.name ?? 'team'}
      </button>
      <p className="hint">The team will draft a task list + implementation plan first. Depending on the project's review policy, you approve the plan (or every Artifact) before code lands — exactly the Antigravity flow.</p>
    </section>
  );

  const howItWorks = (
    <section className="panel" aria-label="How Luna Command works">
      <div className="panel-header"><span className="panel-title"><span className="tick" /> How a mission flows</span></div>
      {[
        { n: '01', t: 'Brief the team', d: 'Pick a project and a team. Every agent on the team — Planner, Builder, Reviewer, Verifier — runs Codex Luna 6, pinned to that team’s account.' },
        { n: '02', t: 'Review the Artifacts', d: 'Task lists, implementation plans, walkthroughs, verification reports. Approve, or request changes — the agent revises and re-requests.' },
        { n: '03', t: 'Proceed with proof', d: 'Under “Always Proceed”, gates open themselves. Under “Plans only” / “Review all”, you hold the keys. Evidence is attached either way.' }
      ].map(s => (
        <div key={s.n} style={{ display: 'flex', gap: 14, padding: '12px 4px', borderBottom: '1px solid var(--hairline)' }}>
          <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--violet-2)', fontSize: 11, paddingTop: 2 }}>{s.n}</span>
          <span><strong style={{ fontSize: 13 }}>{s.t}</strong><br /><span style={{ color: 'var(--text-2)', fontSize: 12, lineHeight: 1.55 }}>{s.d}</span></span>
        </div>
      ))}
      <div className="divider" />
      <div className="label">Recent missions</div>
      {state.missions.slice(0, 4).map(m => (
        <button key={m.id} className="list-row mission-row" onClick={() => selectMission(m.id)} style={{ width: '100%', color: 'inherit', background: 'none', border: 'none', borderRadius: 'var(--r-sm)', textAlign: 'left' }}>
          <span className="mission-title">{m.title}</span>
          <span className="mission-sub">{timeAgo(m.createdAt)}</span>
        </button>
      ))}
    </section>
  );

  if (!mission) {
    return (
      <div className="view">
        <div className="section-head">
          <div><h2>Mission Console</h2><p>Brief a team. Hold the gates. Ship with evidence.</p></div>
        </div>
        <div className="console-layout">
          {composer}
          {howItWorks}
        </div>
      </div>
    );
  }

  const mTeam = state.teams.find(t => t.id === mission.teamId);
  const mAccount = state.accounts.find(a => a.id === mission.accountId) ?? null;

  return (
    <div className="view">
      <div className="section-head" style={{ alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="icon-btn" onClick={onBack} aria-label="Back to console"><Icons.back /></button>
          <div>
            <h2 style={{ fontSize: 17 }}>{mission.title}</h2>
            <p>{mTeam?.name} · {mAccount?.label ?? 'unbound'} · {LUNA_MODEL_ID}</p>
          </div>
        </div>
        <span className={`status ${mission.status}`}>{mission.status.replace(/_/g, ' ')}</span>
      </div>

      {/* gate banner */}
      {gate && (
        <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 14px', marginBottom: 12, borderRadius: 'var(--r-md)', border: '1px solid rgba(245,200,110,.45)', background: 'rgba(245,200,110,.07)' }}>
          <Icons.alertTriangle />
          <div style={{ flex: 1, minWidth: 200 }}>
            <strong style={{ fontSize: 13 }}>Operator review required — {gate.type}</strong>
            <div style={{ fontSize: 11, color: 'var(--text-2)' }}>Luna 6 is holding at the gate. Approve to proceed, or request changes.</div>
          </div>
          <button className="btn btn-amber btn-sm" onClick={() => onOpenArtifact(mission.id, gate.id)}><Icons.doc /> Review artifact</button>
          <button className="btn btn-green btn-sm" onClick={() => approveArtifact(mission.id, gate.id)}><Icons.check /> Approve</button>
        </div>
      )}

      <div className="progress" aria-hidden="true"><div className="progress-fill" style={{ width: `${mission.progress}%` }} /></div>

      <div className="console-layout" style={{ marginTop: 12 }}>
        {/* ── TERMINAL ── */}
        <div className="console" aria-label="Agent console">
          <div className="console-bar">
            <span className="cdot" style={{ background: '#fb7185' }} />
            <span className="cdot" style={{ background: '#f5c86e' }} />
            <span className="cdot" style={{ background: '#34d399' }} />
            <span className="console-title">{mTeam?.callsign ?? 'AGENT'} · luna-6 · {mAccount?.label ?? 'unbound'}</span>
          </div>
          <div className="console-body" ref={consoleRef}>
            {mission.events.length === 0 && <div className="event-line"><span className="event-text" style={{ color: 'var(--text-3)' }}>Dispatching…</span></div>}
            {mission.events.map(e => (
              <div key={e.id} className={`event-line lvl-${e.level}`}>
                <span className="event-time">{fmtTime(e.t)}</span>
                {e.role && <span className="event-role">{e.role}</span>}
                <span className="event-text">{e.text}</span>
              </div>
            ))}
            {running && <div className="event-line"><span className="event-time">{fmtTime(Date.now())}</span><span className="event-role">luna-6</span><span className="event-text"><span className="caret" /></span></div>}
            {mission.status === 'failed' && <div className="event-line lvl-error"><span className="event-text">▼ run halted — fix the issue above or re-launch.</span></div>}
          </div>
        </div>

        {/* ── ARTIFACTS ── */}
        <section className="panel" aria-label="Artifacts">
          <div className="panel-header"><span className="panel-title"><span className="tick" style={{ background: 'var(--amber)', boxShadow: '0 0 8px var(--amber)' }} /> Artifacts · {mission.artifacts.length}</span></div>
          {mission.artifacts.length === 0 && <div className="empty" style={{ padding: 18 }}><div className="empty-glyph">📄</div><p>Artifacts materialize here — task list, plan, walkthrough, verification — as the agents work.</p></div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {mission.artifacts.map(a => (
              <button key={a.id} className="artifact-item" onClick={() => onOpenArtifact(mission.id, a.id)}>
                <span className="artifact-top">
                  <span className="artifact-icon">{ART_ICON[a.type]}</span>
                  <span className="artifact-name">{a.title}</span>
                  <span className={`artifact-status ${a.status}`}>{a.status.replace('_', ' ')}</span>
                </span>
                <span className="artifact-meta">
                  <span>{a.author.toUpperCase()}</span>·<span>v{a.version}</span>·
                  {a.simulated ? <span className="sim-badge">simulated</span> : <span className="live-badge">live luna-6</span>}·
                  <span>{a.comments.length} notes</span>
                </span>
              </button>
            ))}
          </div>
          <div className="divider" />
          <div className="label">Mission fuel</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-2)' }}>
            <span>tokens used</span><span style={{ color: 'var(--text)' }}>{mission.tokensUsed.toLocaleString()}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-2)', marginTop: 6 }}>
            <span>opened</span><span style={{ color: 'var(--text)' }}>{new Date(mission.createdAt).toLocaleString()}</span>
          </div>
        </section>
      </div>

      {/* follow-up CTA once done */}
      {mission.status === 'done' && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 18 }}>
          <button className="btn btn-primary" onClick={onBack}><Icons.rocket /> Mission complete — launch the next one</button>
        </div>
      )}
    </div>
  );
}
