// ── Luna Command · domain model ──────────────────────────────────────────────
// Antigravity-style agent-first platform, specialized: every agent on every
// team, across every connected account, runs the same model — Codex "luna-6".

export const LUNA_MODEL_ID = 'luna-6' as const;
export const LUNA_MODEL_LABEL = 'Codex Luna 6' as const;
export const DEFAULT_BASE_URL = 'https://api.openai.com/v1/chat/completions';

export type ReviewPolicy = 'always_proceed' | 'plans_only' | 'review_all';
export type AccountStatus = 'untested' | 'healthy' | 'rate_limited' | 'error';
export type ArtifactType = 'tasklist' | 'plan' | 'walkthrough' | 'verification';
export type ArtifactStatus = 'pending' | 'approved' | 'changes_requested';
export type MissionStatus =
  | 'planning'
  | 'awaiting_plan_review'
  | 'awaiting_artifact_review'
  | 'executing'
  | 'verifying'
  | 'done'
  | 'failed';

export interface AccountProfile {
  id: string;
  label: string;
  email: string;
  plan: string; // e.g. "Plus", "Pro", "Enterprise" — informational
  color: string;
  /** 'apiKey' today; 'oauth' is the stubbed Codex sign-in provider for later. */
  provider: 'apiKey' | 'oauth';
  apiKey: string;
  baseUrl: string;
  status: AccountStatus;
  statusDetail?: string;
  usage: { requests: number; tokens: number; windowLabel: string };
  addedAt: number;
  lastUsedAt?: number;
}

export interface AgentRole {
  id: string;
  name: string;
  persona: string;
  color: string;
  does: string;
}

export interface Team {
  id: string;
  name: string;
  callsign: string;
  mission: string;
  color: string;
  icon: string; // single glyph
  accountId: string | null; // which account this team runs on
  model: typeof LUNA_MODEL_ID;
  roles: AgentRole[];
  createdAt: number;
}

export interface Project {
  id: string;
  name: string;
  folders: string[];
  reviewPolicy: ReviewPolicy;
  teamIds: string[];
  createdAt: number;
}

export interface ArtifactComment {
  id: string;
  author: string;
  text: string;
  at: number;
}

export interface Artifact {
  id: string;
  type: ArtifactType;
  title: string;
  body: string;
  status: ArtifactStatus;
  version: number;
  author: string; // role name
  createdAt: number;
  comments: ArtifactComment[];
  simulated: boolean;
}

export interface RunEvent {
  id: string;
  t: number;
  role?: string;
  level: 'info' | 'tool' | 'ok' | 'warn' | 'error';
  text: string;
}

export interface Mission {
  id: string;
  title: string;
  prompt: string;
  projectId: string;
  teamId: string;
  accountId: string | null;
  status: MissionStatus;
  createdAt: number;
  tokensUsed: number;
  events: RunEvent[];
  artifacts: Artifact[];
  /** which artifact gate we're currently waiting on, if any */
  waitingOn?: ArtifactType;
  progress: number; // 0-100
}

export interface AppSettings {
  defaultBaseUrl: string;
  temperature: number;
  maxConcurrent: number;
  demoMode: 'auto' | 'always' | 'never';
  notifications: boolean;
  haptics: boolean;
  theme: 'luna-dark';
}

export interface AppState {
  version: number;
  accounts: AccountProfile[];
  teams: Team[];
  projects: Project[];
  missions: Mission[];
  settings: AppSettings;
  activeProjectId: string | null;
  activeMissionId: string | null;
}
