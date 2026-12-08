import React, { useState } from 'react';
import { useStore } from '../store';
import { Icons } from '../components/icons';
import { DEFAULT_BASE_URL, LUNA_MODEL_ID, LUNA_MODEL_LABEL } from '../types';

export default function Settings() {
  const { state, updateSettings, resetWorkspace, purgeMissions } = useStore();
  const [exported, setExported] = useState(false);
  const s = state.settings;

  const exportState = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'luna-command-workspace.json'; a.click();
    URL.revokeObjectURL(url);
    setExported(true);
    setTimeout(() => setExported(false), 1800);
  };

  return (
    <div className="view">
      <div className="section-head">
        <div><h2>Settings</h2><p>Runtime, model lock, and workspace housekeeping.</p></div>
      </div>

      {/* ── MODEL LOCK ── */}
      <section className="panel" style={{ marginBottom: 14 }}>
        <div className="panel-header"><span className="panel-title"><span className="tick" style={{ background: 'var(--amber)', boxShadow: '0 0 8px var(--amber)' }} /> Model lockdown</span><span className="chip amber panel-action"><Icons.lock /> enforced</span></div>
        <div className="form-row">
          <div className="field">
            <label className="label" htmlFor="lm">Every agent · every team · every account</label>
            <input id="lm" className="input mono" value={`${LUNA_MODEL_ID} — ${LUNA_MODEL_LABEL}`} readOnly disabled aria-label="Model locked to Codex Luna 6" style={{ color: 'var(--amber)', fontWeight: 600 }} />
            <p className="hint">Luna Command deliberately runs one model. To change it, edit <code>LUNA_MODEL_ID</code> in <code>src/types.ts</code> and rebuild — by design, not by accident.</p>
          </div>
          <div className="field">
            <label className="label" htmlFor="dbu">Default endpoint (OpenAI-compatible)</label>
            <input id="dbu" className="input mono" value={s.defaultBaseUrl} onChange={e => updateSettings({ defaultBaseUrl: e.target.value })} />
            <p className="hint">Accounts created later inherit this; each account can override it. Codex Luna 6 speaks the Chat Completions wire format.</p>
          </div>
        </div>
        <div className="form-row">
          <div className="field">
            <label className="label" htmlFor="temp">Temperature — {s.temperature.toFixed(2)}</label>
            <input id="temp" type="range" min={0} max={1} step={0.05} value={s.temperature} onChange={e => updateSettings({ temperature: Number(e.target.value) })} style={{ width: '100%', accentColor: '#8b5cf6' }} />
            <p className="hint">Low by default — agents should be boring in the right ways.</p>
          </div>
          <div className="field">
            <label className="label" htmlFor="mc">Max concurrent runs per team</label>
            <input id="mc" className="input" type="number" min={1} max={8} value={s.maxConcurrent} onChange={e => updateSettings({ maxConcurrent: Math.max(1, Number(e.target.value) || 1) })} />
            <p className="hint">Antigravity-style async orchestration; concurrency is queued per account to respect rate limits.</p>
          </div>
        </div>
      </section>

      {/* ── EXECUTION MODE ── */}
      <section className="panel" style={{ marginBottom: 14 }}>
        <div className="panel-header"><span className="panel-title"><span className="tick" /> Execution mode</span></div>
        <div className="seg" role="group" aria-label="Execution mode">
          {([
            { id: 'auto', label: 'Auto (keys → live, else simulated)' },
            { id: 'always', label: 'Simulated always' },
            { id: 'never', label: 'Live only — fail loudly' }
          ] as const).map(opt => (
            <button key={opt.id} className={s.demoMode === opt.id ? 'active' : ''} onClick={() => updateSettings({ demoMode: opt.id })} aria-pressed={s.demoMode === opt.id}>{opt.label}</button>
          ))}
        </div>
        <p className="hint">Simulated artifacts are <em>always labelled</em> as simulated — nothing fake is ever passed off as Luna 6 output. Connect a key in Accounts to go live.</p>
      </section>

      {/* ── WORKSPACE ── */}
      <section className="panel" style={{ marginBottom: 14 }}>
        <div className="panel-header"><span className="panel-title"><span className="tick" style={{ background: 'var(--cyan)', boxShadow: '0 0 8px var(--cyan)' }} /> Workspace</span></div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, cursor: 'pointer' }}>
            <input type="checkbox" checked={s.notifications} onChange={e => updateSettings({ notifications: e.target.checked })} style={{ accentColor: '#8b5cf6', width: 16, height: 16 }} />
            Notify me when a gate opens (artifact awaiting review)
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, cursor: 'pointer' }}>
            <input type="checkbox" checked={s.haptics} onChange={e => updateSettings({ haptics: e.target.checked })} style={{ accentColor: '#8b5cf6', width: 16, height: 16 }} />
            Haptic tick on gate decisions (Android)
          </label>
        </div>
        <div className="divider" />
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-sm" onClick={exportState}><Icons.download /> {exported ? 'Exported ✓' : 'Export workspace JSON'}</button>
          <button className="btn btn-sm" onClick={() => { if (window.confirm('Purge all missions and artifacts? Accounts, teams and projects are kept.')) purgeMissions(); }}><Icons.trash /> Purge missions</button>
          <button className="btn btn-red btn-sm" onClick={() => { if (window.confirm('Reset the entire workspace to the demo seed?')) resetWorkspace(); }}><Icons.refresh /> Reset workspace</button>
        </div>
      </section>

      {/* ── ABOUT ── */}
      <section className="panel">
        <div className="panel-header"><span className="panel-title"><span className="tick" style={{ background: 'var(--violet-2)' }} /> About</span></div>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <span style={{ fontSize: 40 }} aria-hidden>🌘</span>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Luna Command <span style={{ color: 'var(--text-3)', fontWeight: 400 }}>v1.0.0</span></div>
            <div style={{ fontSize: 12, color: 'var(--text-2)', lineHeight: 1.6 }}>An agent-first command center in the spirit of Google Antigravity — rebuilt for multi-account operations.
              Teams of <strong>Codex Luna 6</strong> agents plan, implement, review and verify; you hold the artifact gates.</div>
            <div className="hint" style={{ marginTop: 6 }}>account mesh · per-team bindings · artifact review policies · evidence-first missions · {DEFAULT_BASE_URL.replace('https://', '')}</div>
          </div>
        </div>
      </section>
    </div>
  );
}
