import React from 'react';
import { useStore } from '../store';
import { Icons } from '../components/icons';
import heroImg from '../assets/luna-hero.jpg';

const compact = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`;

export function timeAgo(t: number): string {
  const s = Math.max(1, Math.floor((Date.now() - t) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default function Dashboard({ onOpenMission, onLaunch }: { onOpenMission: (id: string) => void; onLaunch: () => void }) {
  const { state } = useStore();
  const active = state.missions.filter(m => m.status !== 'done' && m.status !== 'failed').length;
  const done = state.missions.filter(m => m.status === 'done').length;
  const liveAccounts = state.accounts.filter(a => a.apiKey.trim()).length;
  const tokens = state.accounts.reduce((sum, a) => sum + a.usage.tokens, 0);
  const activeProject = state.projects.find(p => p.id === state.activeProjectId) ?? state.projects[0];

  return (
    <div className="view">
      {/* ── HERO ── */}
      <div className="hero">
        <img src={heroImg} alt="Lunar command aurora" />
        <div className="hero-content">
          <span className="eyebrow"><Icons.moon size={12} /> Agent-first · Codex Luna 6</span>
          <h1>Every agent.<br />Every account.<br /><span className="grad">One moon.</span></h1>
          <p>Teams of Luna 6 agents — planning, building, reviewing and verifying — each team flying its own account, orchestrated like Google Antigravity, scoped to one mission.</p>
          <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={onLaunch}><Icons.rocket /> Launch a mission</button>
          </div>
        </div>
      </div>

      {/* ── KPI STRIP ── */}
      <div className="kpi-grid" role="region" aria-label="Fleet metrics">
        <div className="kpi"><div className="k-label">Active runs</div><div className="k-value">{active}</div><div className="k-sub">missions in flight</div></div>
        <div className="kpi"><div className="k-label">Missions done</div><div className="k-value">{done}</div><div className="k-sub">evidence attached</div></div>
        <div className="kpi"><div className="k-label">Accounts live</div><div className="k-value">{liveAccounts}<small> / {state.accounts.length}</small></div><div className="k-sub">Codex Luna 6 keys on file</div></div>
        <div className="kpi"><div className="k-label">Tokens routed</div><div className="k-value">{compact(tokens)}</div><div className="k-sub">across the account mesh</div></div>
      </div>

      <div className="grid-2">
        {/* ── MISSION LOG ── */}
        <section className="panel" aria-label="Recent missions">
          <div className="panel-header">
            <span className="panel-title"><span className="tick" /> Mission log</span>
            <button className="btn btn-sm panel-action" onClick={onLaunch}><Icons.plus /> New mission</button>
          </div>
          {state.missions.length === 0 && (
            <div className="empty"><div className="empty-glyph">🛰️</div><strong>No missions yet</strong><p>Launch your first mission — a team of Luna 6 agents will plan it, you'll review the plan, then they build and verify.</p></div>
          )}
          {state.missions.slice(0, 6).map(m => {
            const team = state.teams.find(t => t.id === m.teamId);
            return (
              <button key={m.id} className="list-row mission-row" onClick={() => onOpenMission(m.id)} style={{ width: '100%', textAlign: 'left', color: 'inherit', background: 'none', border: 'none', borderBottom: '1px solid var(--hairline)', borderRadius: 0 }}>
                <span className="team-glyph" style={{ width: 34, height: 34, fontSize: 15, background: team?.color ?? '#8b5cf6', borderRadius: 10 }}>{team?.icon ?? '✦'}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="mission-title">{m.title}</span>
                  <span className="mission-sub">{team?.callsign ?? '—'} · {timeAgo(m.createdAt)} · {m.artifacts.length} artifacts</span>
                </span>
                <span className={`status ${m.status}`}>{m.status.replace(/_/g, ' ')}</span>
              </button>
            );
          })}
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* ── ACCOUNT MESH ── */}
          <section className="panel" aria-label="Account mesh">
            <div className="panel-header"><span className="panel-title"><span className="tick" style={{ background: 'var(--amber)', boxShadow: '0 0 8px var(--amber)' }} /> Account mesh</span></div>
            {state.accounts.slice(0, 4).map(a => (
              <div className="list-row" key={a.id} style={{ padding: '8px 6px' }}>
                <span className="acct-dot" style={{ background: a.color, boxShadow: `0 0 8px ${a.color}66` }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{a.label}</span>
                  <span className="mission-sub" style={{ display: 'block' }}>{a.provider === 'oauth' ? 'Codex OAuth (stub)' : 'API key'} · {a.plan}</span>
                </span>
                <span className={`chip ${a.status === 'healthy' ? 'green' : a.status === 'error' || a.status === 'rate_limited' ? 'red' : 'amber'}`} style={{ fontSize: 8 }}>
                  {a.status === 'untested' ? 'untested' : a.status.replace('_', ' ')}
                </span>
              </div>
            ))}
            <p className="hint" style={{ marginTop: 8 }}>Every team is pinned to one account; all agents speak <strong style={{ color: 'var(--amber)' }}>Codex Luna 6</strong>. Keys never leave this device.</p>
          </section>

          {/* ── TEAM FLEET ── */}
          <section className="panel" aria-label="Team fleet">
            <div className="panel-header"><span className="panel-title"><span className="tick" style={{ background: 'var(--violet-2)', boxShadow: '0 0 8px var(--violet-2)' }} /> Team fleet</span></div>
            {state.teams.map(t => {
              const acc = state.accounts.find(a => a.id === t.accountId);
              return (
                <div className="list-row" key={t.id} style={{ padding: '7px 6px' }}>
                  <span className="team-glyph" style={{ width: 28, height: 28, fontSize: 12, borderRadius: 8, background: t.color }}>{t.icon}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>{t.name}</span>
                    <span className="mission-sub" style={{ display: 'block' }}>→ {acc ? acc.label : 'unbound'}</span>
                  </span>
                  <span className="model-pill">luna-6</span>
                </div>
              );
            })}
            {activeProject && (
              <p className="hint" style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 6 }}><Icons.gitBranch /> Project: <strong style={{ color: 'var(--text)' }}>{activeProject.name}</strong> · {activeProject.folders.length} root{activeProject.folders.length === 1 ? '' : 's'} · policy <strong style={{ color: 'var(--amber)' }}>{activeProject.reviewPolicy.replace('_', ' ')}</strong></p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
