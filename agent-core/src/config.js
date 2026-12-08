// agent-core · configuration from environment — secrets never touch disk in plain text
import { randomBytes } from 'node:crypto';

function parseAccounts(raw) {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) throw new Error('LUNA_ACCOUNTS must be a JSON array');
    return list.map((a, i) => ({
      id: String(a.id ?? `acc-${i + 1}`),
      label: String(a.label ?? a.id ?? `Account ${i + 1}`),
      email: a.email ? String(a.email) : null,
      plan: String(a.plan ?? 'ChatGPT Plus'),
      color: String(a.color ?? ['#8b5cf6', '#22d3ee', '#34d399', '#f5c86e', '#fb7185'][i % 5]),
      // Per-account Codex home (each holds its own codex auth.json) or an API key
      codexHome: a.codexHome ? String(a.codexHome) : null,
      apiKey: a.apiKey ? String(a.apiKey) : null,
      baseUrl: String(a.baseUrl ?? 'https://api.openai.com/v1/chat/completions'),
      workspace: a.workspace ? String(a.workspace) : null
    }));
  } catch (err) {
    console.error('[agent-core] Failed to parse LUNA_ACCOUNTS:', err.message);
    process.exit(1);
  }
}

const accounts = parseAccounts(process.env.LUNA_ACCOUNTS);

export const config = {
  port: Number(process.env.PORT ?? 8787),
  host: process.env.HOST ?? '0.0.0.0',
  // Bearer token the Android app presents. Required in production; auto-generated in dev if absent.
  token: process.env.LUNA_TOKEN ?? (() => {
    const t = randomBytes(24).toString('hex');
    console.warn('[agent-core] LUNA_TOKEN not set — generated ephemeral token for this run:\n  LUNA_TOKEN=' + t);
    return t;
  })(),
  dataDir: process.env.LUNA_DATA_DIR ?? new URL('../data', import.meta.url).pathname,
  mode: (process.env.LUNA_MODE ?? 'cli').toLowerCase(), // cli | api | simulate
  model: process.env.LUNA_MODEL ?? 'luna-6',
  accounts,
  maxConcurrent: Math.max(1, Number(process.env.LUNA_MAX_CONCURRENT ?? 3)),
  phaseTimeoutMs: Math.max(60_000, Number(process.env.LUNA_PHASE_TIMEOUT_MS ?? 15 * 60_000)),
  maxCaptureChars: Math.max(10_000, Number(process.env.LUNA_MAX_CAPTURE_CHARS ?? 256_000)),
  workspaceRoot: process.env.LUNA_WORKSPACE ?? null, // optional real repo the agents may edit (dangerous by design)
  sandboxPerMission: (process.env.LUNA_SANDBOX_PER_MISSION ?? 'true') !== 'false',
  corsOrigin: process.env.LUNA_CORS_ORIGIN ?? '*'
};

export function accountPublic(a) {
  return {
    id: a.id, label: a.label, email: a.email, plan: a.plan, color: a.color,
    auth: a.codexHome ? 'codex-cli' : a.apiKey ? 'api-key' : 'unconfigured',
    configured: !!(a.codexHome || a.apiKey)
  };
}
