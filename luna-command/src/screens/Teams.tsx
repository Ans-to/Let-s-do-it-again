import React, { useMemo, useState } from 'react';
import { useStore } from '../store';
import { Icons } from '../components/icons';
import { LUNA_MODEL_ID } from '../types';

const COLORS = ['#8b5cf6', '#22d3ee', '#34d399', '#f5c86e', '#fb7185', '#a78bfa', '#38bdf8'];
const GLYPHS = ['✦', '⬢', '◉', '▲', '◈', '⬣', '✺'];

export default function Teams({ onLaunchWithTeam }: { onLaunchWithTeam: (teamId: string) => void }) {
  const { state, addTeam, updateTeam, bindTeamAccount, removeTeam, selectMission } = useStore();
  const [formOpen, setFormOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [mission, setMission] = useState('');
  const [color, setColor] = useState(COLORS[0]);
  const [icon, setIcon] = useState(GLYPHS[0]);
  const [accountId, setAccountId] = useState(state.accounts[0]?.id ?? '');

  const selected = state.teams.find(t => t.id === selectedId) ?? null;
  const missionsFor = useMemo(
    () => (teamId: string) => state.missions.filter(m => m.teamId === teamId),
    [state.missions]
  );

  const submit = () => {
    if (!name.trim()) return;
    addTeam({
      name: name.trim(),
      callsign: `TEM-${String(state.teams.length + 1).padStart(2, '0')}`,
      mission: mission.trim() || 'General-purpose delivery squad.',
      color, icon,
      accountId: accountId || null
    });
    setName(''); setMission(''); setFormOpen(false);
  };

  return (
    <div className="view">
      <div className="section-head">
        <div><h2>Agent Teams</h2><p>Four minds, one loop — Planner, Builder, Reviewer, Verifier. All Codex Luna 6.</p></div>
        <button className="btn btn-primary" onClick={() => setFormOpen(v => !v)}><Icons.plus /> New team</button>
      </div>

      {/* create form */}
      {formOpen && (
        <section className="panel" style={{ marginBottom: 14, borderColor: 'rgba(139,92,246,.35)' }} aria-label="Create team">
          <div className="panel-header"><span className="panel-title"><span className="tick" /> Roll out a new squad</span></div>
          <div className="form-row">
            <div className="field" style={{ flex: 1.3 }}>
              <label className="label" htmlFor="tname">Team name</label>
              <input id="tname" className="input" autoFocus placeholder="Design Systems Vanguard" value={name} onChange={e => setName(e.target.value)} />
            </div>
            <div className="field">
              <label className="label" htmlFor="tacc">Runs on account</label>
              <select id="tacc" className="select" value={accountId} onChange={e => setAccountId(e.target.value)}>
                <option value="">Unbound (simulated)</option>
                {state.accounts.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
            </div>
          </div>
          <div className="field">
            <label className="label" htmlFor="tmission">Charter</label>
            <input id="tmission" className="input" placeholder="What does this team own?" value={mission} onChange={e => setMission(e.target.value)} />
          </div>
          <div className="form-row" style={{ alignItems: 'end' }}>
            <div className="field">
              <span className="label">Sigil colour</span>
              <div style={{ display: 'flex', gap: 8 }}>{COLORS.map(c => (
                <button key={c} onClick={() => setColor(c)} aria-label={`colour ${c}`} style={{ width: 26, height: 26, borderRadius: 8, background: c, border: color === c ? '2px solid #fff' : '2px solid transparent', cursor: 'pointer' }} />
              ))}</div>
            </div>
            <div className="field">
              <span className="label">Glyph</span>
              <div style={{ display: 'flex', gap: 8 }}>{GLYPHS.map(g => (
                <button key={g} onClick={() => setIcon(g)} className="btn btn-sm" style={{ padding: '6px 10px', fontSize: 15, borderColor: icon === g ? 'var(--amber)' : undefined }}>{g}</button>
              ))}</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn btn-primary" onClick={submit} disabled={!name.trim()}><Icons.check /> Deploy team</button>
            <button className="btn btn-ghost" onClick={() => setFormOpen(false)}>Cancel</button>
          </div>
        </section>
      )}

      {/* selected team detail */}
      {selected && (
        <section className="panel" style={{ marginBottom: 14, borderColor: `${selected.color}55` }} aria-label="Team detail">
          <div className="panel-header">
            <span className="team-glyph" style={{ width: 38, height: 38, background: selected.color, borderRadius: 11 }}>{selected.icon}</span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{selected.name} <span className="callsign" style={{ marginLeft: 6 }}>{selected.callsign}</span></div>
              <div style={{ fontSize: 11, color: 'var(--text-2)' }}>{selected.mission}</div>
            </div>
            <button className="icon-btn" style={{ marginLeft: 'auto' }} onClick={() => setSelectedId(null)} aria-label="Close"><Icons.x /></button>
          </div>

          <div className="form-row">
            <div className="field">
              <label className="label" htmlFor="bind">Account binding — this team's agents spend from this account</label>
              <select id="bind" className="select" value={selected.accountId ?? ''} onChange={e => bindTeamAccount(selected.id, e.target.value || null)}>
                <option value="">Unbound (simulated runs)</option>
                {state.accounts.map(a => <option key={a.id} value={a.id}>{a.label} — {a.plan}</option>)}
              </select>
            </div>
            <div className="field">
              <label className="label">Model (locked)</label>
              <input className="input mono" value={`${LUNA_MODEL_ID} · Codex (luna-6)`} readOnly disabled aria-label="Model locked to Codex Luna 6" />
            </div>
          </div>

          <div className="label">Roster — every role runs {LUNA_MODEL_ID}</div>
          <div className="team-grid" style={{ marginBottom: 12 }}>
            {selected.roles.map(r => (
              <div key={r.id} style={{ background: 'var(--bg-2)', border: '1px solid var(--hairline)', borderRadius: 'var(--r-sm)', padding: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ width: 9, height: 9, borderRadius: '50%', background: r.color, boxShadow: `0 0 8px ${r.color}` }} />
                  <strong style={{ fontSize: 12.5 }}>{r.name}</strong>
                  <span className="model-pill" style={{ marginLeft: 'auto' }}>luna-6</span>
                </div>
                <p style={{ margin: '8px 0 6px', fontSize: 11, color: 'var(--text-2)', lineHeight: 1.5 }}>{r.persona}</p>
                <div className="hint" style={{ margin: 0 }}>{r.does}</div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-primary btn-sm" onClick={() => onLaunchWithTeam(selected.id)}><Icons.rocket /> Launch mission with this team</button>
            <button className="btn btn-red btn-sm" onClick={() => { if (window.confirm(`Retire team "${selected.name}"? Mission history is kept.`)) { removeTeam(selected.id); setSelectedId(null); } }}><Icons.trash /> Retire team</button>
          </div>

          {missionsFor(selected.id).length > 0 && (
            <>
              <div className="divider" />
              <div className="label">Missions by this team</div>
              {missionsFor(selected.id).slice(0, 4).map(m => (
                <button key={m.id} className="list-row mission-row" onClick={() => selectMission(m.id)} style={{ width: '100%', background: 'none', border: 'none', color: 'inherit', textAlign: 'left', borderRadius: 'var(--r-sm)' }}>
                  <span className="mission-title">{m.title}</span>
                  <span className={`status ${m.status}`} style={{ fontSize: 8 }}>{m.status.replace(/_/g, ' ')}</span>
                </button>
              ))}
            </>
          )}
        </section>
      )}

      {/* team grid */}
      <div className="team-grid">
        {state.teams.map(t => {
          const acc = state.accounts.find(a => a.id === t.accountId);
          const ms = missionsFor(t.id);
          const doneMs = ms.filter(m => m.status === 'done').length;
          return (
            <button key={t.id} className="team-card" onClick={() => setSelectedId(t.id)} aria-label={`Open team ${t.name}`}>
              <div className="team-card-top">
                <span className="team-glyph" style={{ background: t.color }}>{t.icon}</span>
                <span style={{ minWidth: 0 }}>
                  <span className="team-name">{t.name}</span>
                  <br /><span className="callsign">{t.callsign}</span>
                </span>
                <span className="model-pill" style={{ marginLeft: 'auto' }}>luna-6</span>
              </div>
              <p className="team-mission">{t.mission}</p>
              <div className="team-meta">
                <div className="meta-row"><span className="k">Account</span><span className="acct-chip"><span className="acct-dot" style={{ background: acc?.color ?? '#555' }} />{acc ? acc.label : 'unbound'}</span></div>
                <div className="meta-row"><span className="k">Missions</span><span className="acct-chip" style={{ color: 'var(--text-2)' }}>{ms.length} total · {doneMs} done</span></div>
              </div>
              <div className="role-row">{t.roles.map(r => <span key={r.id} className="role-tag" style={{ borderColor: `${r.color}55`, color: r.color }}>{r.name}</span>)}</div>
            </button>
          );
        })}
      </div>

      <div className="empty" style={{ marginTop: 18 }}>
        <div className="empty-glyph">🛰️</div>
        <p><strong>Multi-account by design.</strong> Bind each squad to its own seat — Personal, Studio Sandbox, Org Work — and Luna Command routes every agent call through that account. Zero cross-talk, isolated quotas, one model everywhere.</p>
      </div>
    </div>
  );
}
