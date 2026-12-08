import React, { useState } from 'react';
import { useStore } from './store';
import Dashboard from './screens/Dashboard';
import Projects from './screens/Projects';
import Teams from './screens/Teams';
import Accounts from './screens/Accounts';
import Settings from './screens/Settings';
import Console from './screens/Console';
import ArtifactViewer from './components/ArtifactViewer';
import { Icons } from './components/icons';

type View = 'dashboard' | 'console' | 'projects' | 'teams' | 'accounts' | 'settings';

const NAV: { id: View; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'dashboard', label: 'Mission Control', icon: Icons.grid },
  { id: 'console', label: 'Console', icon: Icons.terminal },
  { id: 'teams', label: 'Teams', icon: Icons.teams },
  { id: 'accounts', label: 'Accounts', icon: Icons.key },
  { id: 'settings', label: 'Settings', icon: Icons.settings }
];

function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M41.5 13.5a17 17 0 1 0 9.2 29.6A13.5 13.5 0 1 1 41.5 13.5Z" fill="url(#lc-crescent)"/>
      <ellipse cx="32" cy="34" rx="23" ry="8.4" stroke="url(#lc-ring)" strokeWidth="3" transform="rotate(-18 32 34)" opacity="0.9"/>
      <defs>
        <linearGradient id="lc-crescent" x1="18" y1="10" x2="46" y2="54" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fdf6e3"/><stop offset="0.55" stopColor="#f5c86e"/><stop offset="1" stopColor="#c98a2e"/>
        </linearGradient>
        <linearGradient id="lc-ring" x1="8" y1="40" x2="56" y2="22" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8b5cf6"/><stop offset="0.5" stopColor="#22d3ee"/><stop offset="1" stopColor="#8b5cf6"/>
        </linearGradient>
      </defs>
    </svg>
  );
}

export default function App() {
  const { state, toasts, dismissToast, selectMission, selectProject } = useStore();
  const [view, setView] = useState<View>('dashboard');
  const [consolePresetTeam, setConsolePresetTeam] = useState<string | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{ missionId: string; artifactId: string } | null>(null);

  const activeProject = state.projects.find(p => p.id === state.activeProjectId) ?? state.projects[0];
  const activeMission = state.missions.find(m => m.id === state.activeMissionId) ?? null;
  const gatesOpen = state.missions.filter(m => m.status === 'awaiting_plan_review' || m.status === 'awaiting_artifact_review').length;

  const openMission = (id: string) => { selectMission(id); setView('console'); };
  const launch = () => { selectMission(null); setView('console'); };
  const launchWithTeam = (teamId: string) => { selectMission(null); setConsolePresetTeam(teamId); setView('console'); };

  const renderView = () => {
    switch (view) {
      case 'dashboard': return <Dashboard onOpenMission={openMission} onLaunch={launch} />;
      case 'console': return (
        <Console
          missionId={state.activeMissionId}
          presetTeamId={consolePresetTeam}
          onBack={() => { selectMission(null); setView('console'); }}
          onOpenArtifact={(missionId, artifactId) => setReviewTarget({ missionId, artifactId })}
        />
      );
      case 'projects': return <Projects />;
      case 'teams': return <Teams onLaunchWithTeam={launchWithTeam} />;
      case 'accounts': return <Accounts />;
      case 'settings': return <Settings />;
    }
  };

  const navButton = (item: typeof NAV[number], className: string) => {
    const Icon = item.icon;
    const isActive = view === item.id;
    return (
      <button key={item.id} className={`${className} ${isActive ? 'active' : ''}`} onClick={() => setView(item.id)} aria-label={item.label} aria-current={isActive ? 'page' : undefined} style={{ position: 'relative' }}>
        <Icon />
        <span>{item.id === 'dashboard' ? 'Control' : item.label}</span>
        {item.id === 'console' && gatesOpen > 0 && (
          <span style={{ position: 'absolute', top: 6, right: 6, minWidth: 17, height: 17, padding: '0 4px', borderRadius: 99, background: 'var(--amber)', color: '#0d0b16', fontSize: 9, fontWeight: 800, display: 'grid', placeItems: 'center', fontFamily: 'var(--font-mono)' }}>{gatesOpen}</span>
        )}
      </button>
    );
  };

  return (
    <>
      <div className="backdrop" aria-hidden="true" />

      <div className="app-shell">
        {/* ── DESKTOP RAIL ── */}
        <nav className="rail" aria-label="Primary navigation">
          <div className="rail-logo" title="Luna Command"><LogoMark size={30} /></div>
          {NAV.map(item => navButton(item, 'rail-btn'))}
          <div className="rail-spacer" />
          <span className="rail-badge">LUNA·6</span>
        </nav>

        {/* ── MAIN ── */}
        <main className="main">
          <header className="topbar">
            <span className="live-dot" title="Runtime online" />
            <div className="topbar-project">
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-3)', letterSpacing: '.14em', textTransform: 'uppercase' }}>Active project</span>
              <select
                aria-label="Active project"
                value={activeProject?.id ?? ''}
                onChange={e => selectProject(e.target.value)}
                style={{ background: 'var(--panel-2)', border: '1px solid var(--hairline-2)', color: 'var(--text)', borderRadius: 8, padding: '6px 10px', fontFamily: 'var(--font-display)', fontSize: 12.5, fontWeight: 600, outline: 'none', maxWidth: 220 }}
              >
                {state.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {activeProject && <span className="folders">{activeProject.folders.join('  ·  ')}</span>}
            </div>
            <div className="topbar-right">
              <span className="model-lock" title="Every agent on every team runs Codex Luna 6"><Icons.lock /><span className="full">luna-6 ·&nbsp;</span>codex</span>
            </div>
          </header>

          <div className="view-scroll">{renderView()}</div>
        </main>
      </div>

      {/* ── MOBILE TAB BAR ── */}
      <nav className="tabbar" aria-label="Primary navigation">
        {NAV.map(item => (
          <button key={item.id} className={`tabbar-btn ${view === item.id ? 'active' : ''}`} onClick={() => setView(item.id)} style={{ position: 'relative' }} aria-current={view === item.id ? 'page' : undefined}>
            <item.icon />
            <span>{item.id === 'dashboard' ? 'Control' : item.label}</span>
            {item.id === 'console' && gatesOpen > 0 && (
              <span style={{ position: 'absolute', top: 4, right: '22%', minWidth: 16, height: 16, padding: '0 4px', borderRadius: 99, background: 'var(--amber)', color: '#0d0b16', fontSize: 8, fontWeight: 800, display: 'grid', placeItems: 'center', fontFamily: 'var(--font-mono)' }}>{gatesOpen}</span>
            )}
          </button>
        ))}
      </nav>

      {/* ── TOASTS ── */}
      <div className="toast-wrap" aria-live="polite">
        {toasts.map(t => (
          <button key={t.id} className={`toast ${t.tone}`} onClick={() => dismissToast(t.id)} style={{ textAlign: 'left' }}>
            {t.tone === 'ok' ? <Icons.checkCircle size={17} /> : t.tone === 'warn' ? <Icons.alertTriangle size={17} /> : <Icons.info size={17} />}
            <span>{t.text}</span>
          </button>
        ))}
      </div>

      {/* ── ARTIFACT REVIEW MODAL ── */}
      {reviewTarget && (
        <ArtifactViewer missionId={reviewTarget.missionId} artifactId={reviewTarget.artifactId} onClose={() => setReviewTarget(null)} />
      )}
    </>
  );
}
