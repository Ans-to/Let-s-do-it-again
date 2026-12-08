// agent-core · HTTP + WebSocket entrypoint — the remote brain for Luna Command
import http from 'node:http';
import { timingSafeEqual, randomUUID } from 'node:crypto';
import express from 'express';
import { WebSocketServer } from 'ws';
import { config, accountPublic } from './config.js';
import { MissionStore } from './store.js';
import { createOrchestrator, httpError } from './gates.js';
import { codexAvailable } from './codex.js';

const VERSION = '1.0.0';

const tokenBuf = Buffer.from(String(config.token));
function tokenOk(presented) {
  if (!presented) return false;
  const b = Buffer.from(String(presented));
  return b.length === tokenBuf.length && timingSafeEqual(b, tokenBuf);
}
const auth = (req, _res, next) => {
  const header = req.headers.authorization ?? '';
  const presented = header.startsWith('Bearer ') ? header.slice(7) : req.query?.token;
  if (!tokenOk(presented)) return next(httpError(401, 'invalid or missing bearer token'));
  next();
};

const store = await new MissionStore(config.dataDir).load();

// ── WebSocket hub ─────────────────────────────────────────────────────────────
/** @type {Set<import('ws').WebSocket & { missionIds: Set<string>, isAlive: boolean }>} */
const sockets = new Set();

function broadcast(missionId, payload) {
  const msg = JSON.stringify({ ...payload, missionId });
  for (const ws of sockets) {
    if (ws.readyState !== ws.OPEN) continue;
    if (ws.missionIds.size && !ws.missionIds.has(missionId) && !ws.missionIds.has('*')) continue;
    ws.send(msg);
  }
}

const orchestrator = createOrchestrator(store, broadcast);

const activeMissions = () => [...store.missions.values()]
  .filter(m => !['done', 'failed'].includes(m.status)).length;

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', config.corsOrigin);
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// ── public meta ───────────────────────────────────────────────────────────────
app.get('/health', async (_req, res) => {
  res.json({ ok: true, version: VERSION, mode: config.mode, model: config.model, missions: store.missions.size });
});
app.get('/v1/meta', auth, async (_req, res) => {
  res.json({
    version: VERSION,
    mode: config.mode,
    model: config.model,
    maxConcurrent: config.maxConcurrent,
    codexAvailable: await codexAvailable(),
    accountCount: config.accounts.length
  });
});

// ── accounts (public shape only) ─────────────────────────────────────────────
app.get('/v1/accounts', auth, (_req, res) => {
  const missions = [...store.missions.values()];
  res.json(config.accounts.map(a => ({
    ...accountPublic(a),
    missions: missions.filter(m => m.accountId === a.id).length,
    done: missions.filter(m => m.accountId === a.id && m.status === 'done').length
  })));
});

// ── missions ─────────────────────────────────────────────────────────────────
app.get('/v1/missions', auth, (req, res) => {
  const limit = Math.min(100, Number(req.query.limit ?? 30));
  res.json(store.list().slice(0, limit));
});

app.get('/v1/missions/:id', auth, (req, res) => {
  const m = store.getFull(req.params.id);
  if (!m) return res.status(404).json({ error: 'mission not found' });
  res.json(m);
});

app.post('/v1/missions', auth, async (req, res, next) => {
  try {
    const { accountId, prompt, title, policy } = req.body ?? {};
    if (!prompt || !String(prompt).trim()) throw httpError(400, 'prompt is required');
    const p = String(policy ?? 'plans_only');
    if (!['always_proceed', 'plans_only', 'review_all'].includes(p)) throw httpError(400, 'invalid policy');
    if (accountId != null) {
      const account = config.accounts.find(a => a.id === accountId);
      if (!account) throw httpError(400, `unknown accountId ${accountId}`);
    }
    if (activeMissions() >= config.maxConcurrent) {
      throw httpError(429, `concurrency cap reached (${config.maxConcurrent}) — wait for a run to finish`);
    }
    const mission = store.create({ accountId: accountId ?? null, prompt: String(prompt), title: title ? String(title) : undefined, policy: p });
    broadcast(mission.id, { type: 'state' });
    void orchestrator.kickoff(mission.id);
    res.status(201).json(mission);
  } catch (err) { next(err); }
});

app.post('/v1/missions/:id/decision', auth, async (req, res, next) => {
  try {
    const { artifactId, action, text } = req.body ?? {};
    if (!artifactId || !action) throw httpError(400, 'artifactId and action are required');
    const result = await orchestrator.decide(req.params.id, String(artifactId), String(action), text);
    broadcast(req.params.id, { type: 'state' });
    res.json(result);
  } catch (err) { next(err); }
});

// ── error handler ─────────────────────────────────────────────────────────────
app.use((err, _req, res, _next) => {
  const status = err.status ?? 500;
  if (status >= 500) console.error('[agent-core]', err);
  res.status(status).json({ error: err.message ?? 'internal error' });
});

const server = http.createServer(app);

// ── WS: /v1/ws?token=…  (or Authorization header) ─────────────────────────────
const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname !== '/v1/ws') { socket.destroy(); return; }
  const header = req.headers.authorization ?? '';
  const presented = url.searchParams.get('token') ?? (header.startsWith('Bearer ') ? header.slice(7) : null);
  if (!tokenOk(presented)) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

wss.on('connection', (ws) => {
  ws.missionIds = new Set();
  ws.isAlive = true;
  sockets.add(ws);
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      if (msg?.type === 'subscribe') {
        if (msg.missionId) ws.missionIds.add(String(msg.missionId)); else ws.missionIds.add('*');
        ws.send(JSON.stringify({ type: 'subscribed', missionIds: [...ws.missionIds] }));
      } else if (msg?.type === 'unsubscribe') {
        ws.missionIds.delete(String(msg.missionId));
      }
    } catch { /* ignore malformed frames */ }
  });
  ws.on('close', () => sockets.delete(ws));
  ws.send(JSON.stringify({ type: 'hello', version: VERSION, mode: config.mode, model: config.model }));
});

setInterval(() => {
  for (const ws of sockets) {
    if (!ws.isAlive) { ws.terminate(); sockets.delete(ws); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch { /* ignore */ }
  }
}, 30_000).unref();

server.listen(config.port, config.host, () => {
  console.log(`[agent-core] Luna Command agent-core v${VERSION} listening on ${config.host}:${config.port}`);
  console.log(`[agent-core] mode=${config.mode} model=${config.model} accounts=${config.accounts.length} token=${config.token === 'unset' ? 'unset' : '****' + String(config.token).slice(-4)}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    console.log(`\n[agent-core] ${sig} — shutting down`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}

export { server, store };
export const wsClientId = () => randomUUID();
