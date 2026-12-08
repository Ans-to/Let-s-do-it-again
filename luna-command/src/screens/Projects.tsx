import React, { useState } from 'react';
import { useStore } from '../store';
import { Icons } from '../components/icons';
import type { ReviewPolicy } from '../types';

const POLICIES: { id: ReviewPolicy; name: string; desc: string; icon: string }[] = [
  { id: 'always_proceed', name: 'Always Proceed', desc: 'Agents open every gate themselves. You read the trail afterwards — Antigravity’s hands-off mode.', icon: '⚡' },
  { id: 'plans_only', name: 'Review Plans', desc: 'You approve the implementation plan; execution and verification proceed autonomously. The balanced default.', icon: '🛡' },
  { id: 'review_all', name: 'Review All', desc: 'Every artifact — task list, plan, walkthrough, verification — waits at the gate for your sign-off.', icon: '🔒' }
];

export default function Projects() {
  const { state, selectProject, addProject, setProjectPolicy, toggleProjectTeam } = useStore();
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [folders, setFolders] = useState('');

  const submit = () => {
    if (!name.trim()) return;
    addProject(name, folders.split(/[\n,]+/).map(s => s.trim()).filter(Boolean));
    setName(''); setFolders(''); setFormOpen(false);
  };

  return (
    <div className="view">
      <div className="section-head">
        <div><h2>Projects &amp; Policies</h2><p>A project is one or more workspace roots with its own review policy and team roster.</p></div>
        <button className="btn btn-primary" onClick={() => setFormOpen(v => !v)}><Icons.plus /> New project</button>
      </div>

      {formOpen && (
        <section className="panel" style={{ marginBottom: 14, borderColor: 'rgba(34,211,238,.3)' }}>
          <div className="panel-header"><span className="panel-title"><span className="tick" style={{ background: 'var(--cyan)', boxShadow: '0 0 8px var(--cyan)' }} /> New workspace</span></div>
          <div className="form-row">
            <div className="field"><label className="label" htmlFor="pn">Project name</label><input id="pn" className="input" autoFocus placeholder="Apollo Redesign" value={name} onChange={e => setName(e.target.value)} /></div>
            <div className="field" style={{ flex: 1.4 }}><label className="label" htmlFor="pf">Workspace roots (one per line)</label><input id="pf" className="input mono" placeholder="~/apollo/web&#10;~/apollo/api" value={folders} onChange={e => setFolders(e.target.value)} /></div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn btn-primary" onClick={submit} disabled={!name.trim()}><Icons.check /> Create project</button>
            <button className="btn btn-ghost" onClick={() => setFormOpen(false)}>Cancel</button>
          </div>
        </section>
      )}

      {state.projects.map(p => {
        const isActive = p.id === state.activeProjectId;
        return (
          <section key={p.id} className="panel" style={{ marginBottom: 14, borderColor: isActive ? 'rgba(139,92,246,.4)' : undefined, boxShadow: isActive ? 'var(--shadow-glow)' : undefined }}>
            <div className="panel-header">
              <span className="panel-title"><span className="tick" style={{ background: isActive ? 'var(--violet-2)' : 'var(--text-3)', boxShadow: isActive ? '0 0 8px var(--violet-2)' : 'none' }} /> <Icons.folderTree />&nbsp;{p.name}</span>
              {isActive
                ? <span className="chip violet panel-action">Active project</span>
                : <button className="btn btn-sm panel-action" onClick={() => selectProject(p.id)}>Make active</button>}
            </div>

            <div className="label">Workspace roots</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
              {p.folders.map(f => <span key={f} className="chip"><Icons.folder />{f}</span>)}
              {p.folders.length === 0 && <span className="hint">No roots yet — add folders when Android file-access lands.</span>}
            </div>

            <div className="divider" />
            <div className="label">Artifact review policy</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginBottom: 14 }}>
              {POLICIES.map(pol => (
                <button key={pol.id} className={`policy-card ${p.reviewPolicy === pol.id ? 'active' : ''}`} onClick={() => setProjectPolicy(p.id, pol.id)} aria-pressed={p.reviewPolicy === pol.id}>
                  <span className="policy-name"><span aria-hidden>{pol.icon}</span>{pol.name}</span>
                  <span className="policy-desc">{pol.desc}</span>
                </button>
              ))}
            </div>

            <div className="label">Roster — teams allowed to work this project</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {state.teams.map(t => {
                const on = p.teamIds.includes(t.id);
                return (
                  <button key={t.id} className={`btn btn-sm ${on ? 'btn-amber' : ''}`} onClick={() => toggleProjectTeam(p.id, t.id)} aria-pressed={on} title={on ? 'Remove from project' : 'Add to project'}>
                    <span aria-hidden>{t.icon}</span>{t.name}{on ? ' ✓' : ''}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
