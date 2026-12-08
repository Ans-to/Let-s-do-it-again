import type { AppState, AgentRole, Team, AccountProfile, Project, Mission } from './types';
import { LUNA_MODEL_ID, DEFAULT_BASE_URL } from './types';

const now = Date.now();
const h = (hoursAgo: number) => now - hoursAgo * 3600_000;

export const ROLE_LIBRARY: Omit<AgentRole, 'id'>[] = [
  { name: 'Planner', persona: 'Staff engineer who writes crisp task lists and implementation plans before any code is touched.', color: '#a78bfa', does: 'Task lists · plans · risk callouts' },
  { name: 'Builder', persona: 'Senior implementation agent. Writes production code, wires tooling, and keeps diffs tight.', color: '#22d3ee', does: 'Code · refactors · migrations' },
  { name: 'Reviewer', persona: 'Paranoid reviewer. Catches regressions, bad abstractions, and missing tests before merge.', color: '#fbbf24', does: 'Code review · audits · fixes' },
  { name: 'Verifier', persona: 'Browser-in-the-loop and test-running verifier. Proves the work end to end.', color: '#34d399', does: 'Tests · browser runs · evidence' }
];

const roles = (prefix: string): AgentRole[] =>
  ROLE_LIBRARY.map((r, i) => ({ ...r, id: `${prefix}-role-${i}` }));

export function seedState(): AppState {
  const accounts: AccountProfile[] = [
    {
      id: 'acc-primary', label: 'Primary · Personal', email: 'you@personal.dev', plan: 'ChatGPT Pro',
      color: '#8b5cf6', provider: 'apiKey', apiKey: '', baseUrl: DEFAULT_BASE_URL,
      status: 'untested', statusDetail: 'No key yet — paste one in Accounts to go live.',
      usage: { requests: 0, tokens: 0, windowLabel: 'this week' }, addedAt: h(240)
    },
    {
      id: 'acc-studio', label: 'Studio · Sandbox', email: 'sandbox@studiolabs.io', plan: 'ChatGPT Plus',
      color: '#22d3ee', provider: 'apiKey', apiKey: '', baseUrl: DEFAULT_BASE_URL,
      status: 'untested', statusDetail: 'No key yet — simulated runs until connected.',
      usage: { requests: 0, tokens: 0, windowLabel: 'this week' }, addedAt: h(220)
    },
    {
      id: 'acc-enterprise', label: 'Org · Work', email: 'agents@northwind.co', plan: 'Enterprise',
      color: '#f5c86e', provider: 'apiKey', apiKey: '', baseUrl: DEFAULT_BASE_URL,
      status: 'untested', statusDetail: 'No key yet — simulated runs until connected.',
      usage: { requests: 0, tokens: 0, windowLabel: 'this week' }, addedAt: h(200)
    }
  ];

  const teams: Team[] = [
    {
      id: 'team-falcon', name: 'Frontend Falcons', callsign: 'FLC-01',
      mission: 'Owns the customer web experience — design systems, app shell, performance.',
      color: '#8b5cf6', icon: '✦', accountId: 'acc-primary', model: LUNA_MODEL_ID,
      roles: roles('falcon'), createdAt: h(238)
    },
    {
      id: 'team-anvil', name: 'Backend Anvil', callsign: 'ANV-02',
      mission: 'Owns APIs, data layer, queues and everything under the floorboards.',
      color: '#22d3ee', icon: '⬢', accountId: 'acc-studio', model: LUNA_MODEL_ID,
      roles: roles('anvil'), createdAt: h(216)
    },
    {
      id: 'team-aegis', name: 'Aegis QA', callsign: 'AEG-03',
      mission: 'Adversarial verification — test plans, browser runs, release evidence.',
      color: '#34d399', icon: '◉', accountId: 'acc-enterprise', model: LUNA_MODEL_ID,
      roles: roles('aegis'), createdAt: h(190)
    },
    {
      id: 'team-forge', name: 'Platform Forge', callsign: 'FRG-04',
      mission: 'Infra, CI/CD, observability, and paved-road tooling for every other team.',
      color: '#f5c86e', icon: '▲', accountId: 'acc-enterprise', model: LUNA_MODEL_ID,
      roles: roles('forge'), createdAt: h(160)
    }
  ];

  const projects: Project[] = [
    {
      id: 'prj-orion', name: 'Orion Web Platform',
      folders: ['~/orion/web', '~/orion/api', '~/orion/design-system'],
      reviewPolicy: 'plans_only', teamIds: ['team-falcon', 'team-anvil', 'team-aegis'],
      createdAt: h(230)
    },
    {
      id: 'prj-nebula', name: 'Nebula Mobile',
      folders: ['~/nebula/app', '~/nebula/gateway'],
      reviewPolicy: 'always_proceed', teamIds: ['team-falcon', 'team-forge'],
      createdAt: h(150)
    }
  ];

  const mission: Mission = {
    id: 'msn-demo-001',
    title: 'Ship dark-mode toggle with system sync',
    prompt: 'Add a dark-mode toggle to the settings page that respects prefers-color-scheme, persists the choice, and syncs across tabs.',
    projectId: 'prj-orion', teamId: 'team-falcon', accountId: 'acc-primary',
    status: 'done', createdAt: h(9), tokensUsed: 184_210, progress: 100,
    events: [
      { id: 'ev1', t: h(9) + 1000, role: 'Planner', level: 'info', text: 'Mission accepted · model luna-6 · bound to acc-primary (Primary · Personal)' },
      { id: 'ev2', t: h(9) + 4200, role: 'Planner', level: 'tool', text: 'read_file src/pages/Settings.tsx · scanned design-system tokens' },
      { id: 'ev3', t: h(9) + 7800, role: 'Planner', level: 'ok', text: 'Implementation plan ready · 6 steps · 2 files touched' },
      { id: 'ev4', t: h(9) + 9000, role: 'Builder', level: 'info', text: 'Plan approved by operator · starting execution' },
      { id: 'ev5', t: h(9) + 21400, role: 'Builder', level: 'tool', text: 'edit src/pages/Settings.tsx · +74 −6' },
      { id: 'ev6', t: h(9) + 26000, role: 'Builder', level: 'tool', text: 'edit src/theme/ThemeProvider.tsx · +31 −2 · localStorage key "orion.theme"' },
      { id: 'ev7', t: h(9) + 34000, role: 'Reviewer', level: 'warn', text: 'Found: no cross-tab sync — switched to BroadcastChannel("orion.theme")' },
      { id: 'ev8', t: h(9) + 47200, role: 'Verifier', level: 'tool', text: 'playwright test settings.theme.spec.ts · 8/8 passed' },
      { id: 'ev9', t: h(9) + 51000, role: 'Verifier', level: 'ok', text: 'Verification evidence attached · mission complete' }
    ],
    artifacts: [
      {
        id: 'art-tasklist', type: 'tasklist', title: 'Task list — Dark mode with system sync',
        status: 'approved', version: 1, author: 'Planner', createdAt: h(9), simulated: true, comments: [
          { id: 'c1', author: 'Operator', text: 'Ship it — match the Orion amber accent in dark.', at: h(9) + 4000 }
        ],
        body: `- [x] Add "Theme" section to Settings page with three-way control (System / Light / Dark)\n- [x] Extend ThemeProvider: resolve system pref via matchMedia, persist "orion.theme"\n- [x] Cross-tab sync over BroadcastChannel("orion.theme")\n- [x] CSS variable audit — no hard-coded #fff/#000 remain\n- [x] Settings copy + a11y (aria-pressed, focus ring)\n- [x] Playwright spec: system sync, persistence, cross-tab broadcast`
      },
      {
        id: 'art-plan', type: 'plan', title: 'Implementation plan — Dark mode',
        status: 'approved', version: 2, author: 'Planner', createdAt: h(9) + 2000, simulated: true, comments: [],
        body: `## Approach\nSingle source of truth in ThemeProvider. Settings only writes intent; the provider resolves system/light/dark and broadcasts changes.\n\n## Changes\n1. \`src/theme/ThemeProvider.tsx\` — intent state + media listener + BroadcastChannel\n2. \`src/pages/Settings.tsx\` — segmented control, persisted optimistically\n3. \`src/styles/tokens.css\` — dark ramp audit (amber accent #f5c86e)\n4. \`e2e/settings.theme.spec.ts\` — 8 assertions\n\n## Risks\n- FOUC on cold load → inline boot script reads localStorage before paint\n- SSR mismatch → theme class applied post-hydrate only`
      },
      {
        id: 'art-walkthrough', type: 'walkthrough', title: 'Walkthrough — Dark mode',
        status: 'approved', version: 1, author: 'Builder', createdAt: h(9) + 30000, simulated: true, comments: [],
        body: `## What changed\n- ThemeProvider now resolves \`system | light | dark\` intent into an effective theme\n- Cross-tab sync via \`BroadcastChannel\` (falls back to \`storage\` events)\n- Settings segmented control with keyboard support\n\n## Diffstat\n\`\`\`\n src/pages/Settings.tsx        | +74 −6\n src/theme/ThemeProvider.tsx   | +31 −2\n src/styles/tokens.css         | +18 −18\n e2e/settings.theme.spec.ts    | +96\n\`\`\`\n\n## Notes\nAmber focus ring retained in dark for contrast (WCAG AA on #141325).`
      },
      {
        id: 'art-verification', type: 'verification', title: 'Verification report — Dark mode',
        status: 'approved', version: 1, author: 'Verifier', createdAt: h(9) + 50000, simulated: true, comments: [],
        body: `## Result: PASS (8/8)\n\n| Check | Result |\n|---|---|\n| System preference respected on first paint | ✅ |\n| Choice persists across reload | ✅ |\n| Cross-tab sync (BroadcastChannel) | ✅ |\n| No FOUC (boot script) | ✅ |\n| Focus ring visible in dark | ✅ |\n| aria-pressed state correct | ✅ |\n| Tokens: zero raw hex in components | ✅ |\n| Build + typecheck clean | ✅ |\n\nBrowser: Chromium 131 · Viewport 1280×800 · Orion dev server @localhost:5173`
      }
    ]
  };

  return {
    version: 1,
    accounts,
    teams,
    projects,
    missions: [mission],
    settings: {
      defaultBaseUrl: DEFAULT_BASE_URL,
      temperature: 0.2,
      maxConcurrent: 3,
      demoMode: 'auto',
      notifications: true,
      haptics: true,
      theme: 'luna-dark'
    },
    activeProjectId: 'prj-orion',
    activeMissionId: null
  };
}
