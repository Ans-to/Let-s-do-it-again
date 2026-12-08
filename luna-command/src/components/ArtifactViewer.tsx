import React, { useMemo, useState } from 'react';
import { useStore } from '../store';
import Markdown from './Markdown';
import { Icons } from './icons';

const TYPE_ICON: Record<string, string> = {
  tasklist: '☑',
  plan: '🗺',
  walkthrough: '🛠',
  verification: '🛡'
};
const TYPE_LABEL: Record<string, string> = {
  tasklist: 'Task List',
  plan: 'Implementation Plan',
  walkthrough: 'Walkthrough',
  verification: 'Verification'
};

export default function ArtifactViewer({
  missionId, artifactId, onClose
}: { missionId: string; artifactId: string; onClose: () => void }) {
  const { state, approveArtifact, requestChanges, addArtifactComment } = useStore();
  const [comment, setComment] = useState('');
  const [changesOpen, setChangesOpen] = useState(false);
  const [changesText, setChangesText] = useState('');

  const mission = state.missions.find(m => m.id === missionId);
  const artifact = mission?.artifacts.find(a => a.id === artifactId);

  const submitComment = () => {
    const t = comment.trim();
    if (!t) return;
    addArtifactComment(missionId, artifactId, t);
    setComment('');
  };
  const submitChanges = () => {
    const t = changesText.trim();
    if (!t) return;
    requestChanges(missionId, artifactId, t);
    setChangesText('');
    setChangesOpen(false);
    onClose();
  };

  const statusLabel = useMemo(() => (artifact?.status ?? '').replace('_', ' '), [artifact?.status]);

  if (!artifact || !mission) {
    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal" onClick={e => e.stopPropagation()}>
          <div className="modal-header"><span style={{ color: 'var(--text-2)' }}>Artifact unavailable</span>
            <button className="icon-btn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Close"><Icons.x /></button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label={artifact.title}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div className="artifact-icon" aria-hidden>{TYPE_ICON[artifact.type]}</div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="chip violet">{TYPE_LABEL[artifact.type]}</span>
              {artifact.simulated
                ? <span className="sim-badge">Simulated · on-device</span>
                : <span className="live-badge">Live · Codex Luna 6</span>}
              <span className="chip">v{artifact.version}</span>
              <span className={`artifact-status ${artifact.status}`}>{statusLabel}</span>
            </div>
            <h2 style={{ margin: '6px 0 0', fontSize: 16.5, letterSpacing: '-0.01em', lineHeight: 1.3 }}>{artifact.title}</h2>
          </div>
          <button className="icon-btn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Close"><Icons.x /></button>
        </div>

        <div className="modal-body">
          <Markdown source={artifact.body} />

          <div className="divider" />
          <div className="label">Operator notes · {artifact.comments.length}</div>
          {artifact.comments.length === 0 && (
            <div style={{ fontSize: 11.5, color: 'var(--text-3)', fontStyle: 'italic' }}>No comments yet — Antigravity-style Artifact feedback lands here and ships straight back into the agent.</div>
          )}
          {artifact.comments.map(c => (
            <div className="comment-row" key={c.id}>
              <span className="comment-author">{c.author}</span>
              <span style={{ color: '#d6d8ec' }}>{c.text}</span>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <input
              className="input"
              placeholder="Leave a comment on this Artifact…"
              value={comment}
              onChange={e => setComment(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && submitComment()}
              aria-label="Comment"
            />
            <button className="btn btn-sm" onClick={submitComment} disabled={!comment.trim()}><Icons.message />Send</button>
          </div>
        </div>

        <div className="modal-footer">
          {artifact.status !== 'approved' ? (
            <>
              <button className="btn btn-green" onClick={() => { approveArtifact(missionId, artifact.id); onClose(); }}>
                <Icons.check /> Approve &amp; proceed
              </button>
              <button className="btn btn-red" onClick={() => setChangesOpen(v => !v)}>
                <Icons.refresh /> Request changes
              </button>
            </>
          ) : (
            <span className="chip green"><Icons.checkCircle /> Approved — locked to evidence trail</span>
          )}
          <span style={{ marginLeft: 'auto', fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--text-3)', letterSpacing: '.1em' }}>
            {artifact.author.toUpperCase()} · {new Date(artifact.createdAt).toLocaleTimeString()}
          </span>
        </div>

        {changesOpen && (
          <div style={{ borderTop: '1px solid var(--hairline)', padding: '13px 18px', background: 'rgba(251,113,133,.05)' }}>
            <label className="label" htmlFor="changes">What should change? The agent will revise and re-request review.</label>
            <textarea
              id="changes" className="textarea" autoFocus
              placeholder="e.g. Keep the system-default path, but make manual override win until the OS preference flips…"
              value={changesText}
              onChange={e => setChangesText(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
              <button className="btn btn-red btn-sm" onClick={submitChanges} disabled={!changesText.trim()}><Icons.send /> Send changes to agent</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setChangesOpen(false)}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
