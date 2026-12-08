import React, { useState } from 'react';
import { useStore } from '../store';
import { Icons } from '../components/icons';
import { DEFAULT_BASE_URL, LUNA_MODEL_ID } from '../types';
import type { AccountProfile } from '../types';

const COLORS = ['#8b5cf6', '#22d3ee', '#34d399', '#f5c86e', '#fb7185', '#a78bfa', '#38bdf8'];
const PLANS = ['ChatGPT Free', 'ChatGPT Plus', 'ChatGPT Pro', 'Team', 'Enterprise', 'API (metered)'];
const compact = (n: number) => n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`;
const maskKey = (k: string) => k ? `•••• •••• ${k.slice(-4)}` : 'no key on file';

interface FormState {
  id: string | null; label: string; email: string; plan: string;
  provider: 'apiKey' | 'oauth'; apiKey: string; baseUrl: string; color: string;
}
const blankForm = (): FormState => ({
  id: null, label: '', email: '', plan: PLANS[1], provider: 'apiKey',
  apiKey: '', baseUrl: DEFAULT_BASE_URL, color: COLORS[0]
});

export default function Accounts() {
  const { state, addAccount, updateAccount, removeAccount, testAccount } = useStore();
  const [form, setForm] = useState<FormState>(blankForm());
  const [formOpen, setFormOpen] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);

  const openNew = () => { setForm(blankForm()); setFormOpen(true); };
  const openEdit = (a: AccountProfile) => {
    setForm({ id: a.id, label: a.label, email: a.email, plan: a.plan, provider: a.provider, apiKey: a.apiKey, baseUrl: a.baseUrl, color: a.color });
    setFormOpen(true);
  };
  const submit = () => {
    if (!form.label.trim() || !form.email.trim()) return;
    const payload = {
      label: form.label.trim(), email: form.email.trim(), plan: form.plan,
      provider: form.provider, apiKey: form.provider === 'apiKey' ? form.apiKey.trim() : '',
      baseUrl: form.baseUrl.trim() || DEFAULT_BASE_URL, color: form.color
    };
    if (form.id) updateAccount(form.id, payload);
    else addAccount(payload);
    setFormOpen(false); setForm(blankForm());
  };

  const runTest = async (id: string) => { setTesting(id); try { await testAccount(id); } finally { setTesting(null); } };

  return (
    <div className="view">
      <div className="section-head">
        <div><h2>Account Mesh</h2><p>One login per seat. Luna Command routes each team's agent calls through its bound account — all on <strong style={{ color: 'var(--amber)' }}>{LUNA_MODEL_ID}</strong>.</p></div>
        <button className="btn btn-primary" onClick={openNew}><Icons.plus /> Add account</button>
      </div>

      {/* ── add / edit form ── */}
      {formOpen && (
        <section className="panel" style={{ marginBottom: 14, borderColor: 'rgba(245,200,110,.3)' }} aria-label="Account form">
          <div className="panel-header"><span className="panel-title"><span className="tick" style={{ background: 'var(--amber)', boxShadow: '0 0 8px var(--amber)' }} /> {form.id ? 'Edit account' : 'Connect a new account'}</span></div>
          <div className="form-row">
            <div className="field"><label className="label" htmlFor="al">Label</label><input id="al" className="input" autoFocus placeholder="Studio · Sandbox" value={form.label} onChange={e => setForm({ ...form, label: e.target.value })} /></div>
            <div className="field"><label className="label" htmlFor="ae">Account email</label><input id="ae" className="input" type="email" placeholder="agents@studiolabs.io" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label className="label" htmlFor="ap">Plan</label><select id="ap" className="select" value={form.plan} onChange={e => setForm({ ...form, plan: e.target.value })}>{PLANS.map(p => <option key={p}>{p}</option>)}</select></div>
            <div className="field"><label className="label" htmlFor="apr">Provider</label>
              <select id="apr" className="select" value={form.provider} onChange={e => setForm({ ...form, provider: e.target.value as 'apiKey' | 'oauth' })}>
                <option value="apiKey">OpenAI API key (works today)</option>
                <option value="oauth">Codex OAuth sign-in (stubbed)</option>
              </select>
            </div>
          </div>
          {form.provider === 'apiKey' ? (
            <>
              <div className="field"><label className="label" htmlFor="ak">Codex / OpenAI API key — stored only on this device</label><input id="ak" className="input mono" type="password" autoComplete="off" placeholder="sk-…" value={form.apiKey} onChange={e => setForm({ ...form, apiKey: e.target.value })} /></div>
              <div className="field"><label className="label" htmlFor="bu">Endpoint (OpenAI-compatible)</label><input id="bu" className="input mono" value={form.baseUrl} onChange={e => setForm({ ...form, baseUrl: e.target.value })} /></div>
            </>
          ) : (
            <p className="hint" style={{ padding: '10px 12px', border: '1px dashed rgba(245,200,110,.4)', borderRadius: 'var(--r-sm)', color: 'var(--amber)' }}>Codex OAuth device-login flow is stubbed for the next drop. The account will be saved now and run simulated until the OAuth provider lands — no team needs rewiring; both providers sit behind the same <code>AccountAuthProvider</code> interface.</p>
          )}
          <div className="field"><span className="label">Mesh colour</span><div style={{ display: 'flex', gap: 8 }}>{COLORS.map(c => <button key={c} onClick={() => setForm({ ...form, color: c })} aria-label={`colour ${c}`} style={{ width: 26, height: 26, borderRadius: 8, background: c, border: form.color === c ? '2px solid #fff' : '2px solid transparent', cursor: 'pointer' }} />)}</div></div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn btn-primary" onClick={submit} disabled={!form.label.trim() || !form.email.trim()}><Icons.check /> {form.id ? 'Save changes' : 'Add to mesh'}</button>
            <button className="btn btn-ghost" onClick={() => setFormOpen(false)}>Cancel</button>
          </div>
        </section>
      )}

      {/* ── account cards ── */}
      <div className="team-grid">
        {state.accounts.map(a => {
          const used = Math.min(100, (a.usage.tokens / 2_000_000) * 100);
          const boundTeams = state.teams.filter(t => t.accountId === a.id);
          const statusChip = a.status === 'healthy' ? 'green' : a.status === 'rate_limited' || a.status === 'error' ? 'red' : 'amber';
          return (
            <article key={a.id} className="account-card" aria-label={`Account ${a.label}`}>
              <div className="account-top">
                <span className="account-avatar" style={{ background: `linear-gradient(135deg, ${a.color}, ${a.color}88)` }}>{a.label.trim().charAt(0).toUpperCase()}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{a.label}</div>
                  <div className="key-preview" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.email}</div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                    <span className="chip" style={{ fontSize: 8 }}>{a.plan}</span>
                    <span className={`chip ${statusChip}`} style={{ fontSize: 8 }}>{a.status.replace('_', ' ')}</span>
                    <span className="chip violet" style={{ fontSize: 8 }}>{LUNA_MODEL_ID}</span>
                  </div>
                </div>
              </div>

              <p className="hint" style={{ margin: 0, minHeight: 30 }}>{a.statusDetail ?? (a.provider === 'oauth' ? 'Codex OAuth — stubbed provider' : maskKey(a.apiKey))}</p>

              <div>
                <div className="meta-row"><span className="k">Tokens routed · {a.usage.windowLabel}</span><span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-2)' }}>{compact(a.usage.tokens)} · {a.usage.requests} req</span></div>
                <div className="quota-track" style={{ marginTop: 5 }}><div className="quota-fill" style={{ width: `${Math.max(used, 2)}%` }} /></div>
              </div>

              <div className="meta-row"><span className="k">Teams bound</span><span style={{ fontSize: 11, color: 'var(--text-2)' }}>{boundTeams.length ? boundTeams.map(t => t.callsign).join(' · ') : 'none'}</span></div>

              <div className="account-actions">
                <button className="btn btn-sm" onClick={() => runTest(a.id)} disabled={testing === a.id}><Icons.beaker /> {testing === a.id ? 'Pinging…' : 'Test Luna 6'}</button>
                <button className="btn btn-sm" onClick={() => openEdit(a)}><Icons.settings /> Edit</button>
                <button className="btn btn-red btn-sm" onClick={() => { if (window.confirm(`Remove account "${a.label}"? Bound teams fall back to simulated runs.`)) removeAccount(a.id); }}><Icons.trash /> Remove</button>
              </div>
            </article>
          );
        })}
      </div>

      <p className="hint" style={{ marginTop: 16, lineHeight: 1.6 }}>
        🔒 Keys are stored locally on this device (web localStorage / Capacitor WebView storage) and sent only to the endpoint you configure — never to any third party.
        For production-grade secret storage on-device, drop in an EncryptedSharedPreferences bridge; the account model already isolates every seat.
      </p>
    </div>
  );
}
