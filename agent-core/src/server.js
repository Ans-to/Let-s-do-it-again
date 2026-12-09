// agent-core · HTTP + WebSocket entrypoint — the remote brain for Luna Command
import http from 'node:http';
import { timingSafeEqual, randomUUID } from 'node:crypto';
import express from 'express';
import { WebSocketServer } from 'ws';
import { config, accountPublic } from './config.js';
import { MissionStore } from './store.js';
import { createOrchestrator, httpError } from './gates.js';
import { codexAvailable } from './codex.js';
import { RoomStore } from './rooms.js';
import { createRoomOrchestrator } from './roomloop.js';
import { SeatLoginManager } from './seats.js';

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
const rooms = await new RoomStore(config.dataDir).load();

// ── WebSocket hub ─────────────────────────────────────────────────────────────
/** @type {Set<import('ws').WebSocket & { missionIds: Set<string>, isAlive: boolean }>} */
const sockets = new Set();

function broadcast(topic, payload) {
  const msg = JSON.stringify({ ...payload, scopeId: topic, missionId: payload.missionId ?? (payload.type?.startsWith('room') ? undefined : topic), roomId: payload.roomId ?? (payload.type?.startsWith('room') ? topic : undefined) });
  for (const ws of sockets) {
    if (ws.readyState !== ws.OPEN) continue;
    if (ws.missionIds.size && !ws.missionIds.has(topic) && !ws.missionIds.has('*')) continue;
    ws.send(msg);
  }
}

const orchestrator = createOrchestrator(store, broadcast);
const seatLogins = new SeatLoginManager();
const roomOrchestrator = createRoomOrchestrator(rooms, broadcast);
const busyRoomCount = () => [...rooms.rooms.values()].filter(r => r.busy).length;

const activeMissions = () => [...store.missions.values()]
  .filter(m => !['done', 'failed'].includes(m.status)).length;

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', config.corsOrigin);
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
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
app.get('/v1/accounts', auth, async (req, res, next) => {
  try {
    const missions = [...store.missions.values()];
    const out = [];
    for (const a of config.accounts) {
      const authStatus = await seatLogins.probeAuth(a);
      out.push({
        ...accountPublic(a),
        authStatus,
        missions: missions.filter(m => m.accountId === a.id).length,
        done: missions.filter(m => m.accountId === a.id && m.status === 'done').length
      });
    }
    res.json(out);
  } catch (err) { next(err); }
});

// ── per-seat ChatGPT login from the phone (codex login --device-auth) ────────
// Antigravity-mobile-style: the operator taps "Log in", the server spawns the
// codex CLI device-auth flow for THAT seat's CODEX_HOME, the phone shows the
// one-time URL + code, the operator authorizes that account, codex writes
// auth.json into the seat home. Tokens never leave the server.
app.post('/v1/accounts/:id/login', auth, async (req, res, next) => {
  try {
    const seat = config.accounts.find(a => a.id === req.params.id);
    if (!seat) throw httpError(404, 'seat not found');
    const result = await seatLogins.startLogin(seat);
    if (result.error && result.status >= 400) return res.status(result.status).json({ error: result.error });
    res.status(result.status === 201 || result.status === 200 ? result.status : 202).json(result);
  } catch (err) { next(err); }
});

app.get('/v1/accounts/:id/login', auth, async (req, res, next) => {
  try {
    const seat = config.accounts.find(a => a.id === req.params.id);
    if (!seat) throw httpError(404, 'seat not found');
    res.json(await seatLogins.loginState(seat));
  } catch (err) { next(err); }
});

app.delete('/v1/accounts/:id/login', auth, async (req, res, next) => {
  try {
    const seat = config.accounts.find(a => a.id === req.params.id);
    if (!seat) throw httpError(404, 'seat not found');
    await seatLogins.cancelLogin(seat.id);
    res.json({ ok: true });
  } catch (err) { next(err); }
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


// ── agents (unlimited; one account per agent) ───────────────────────────────
app.get('/v1/agents', auth, (_req, res) => res.json(rooms.listAgents()));

app.post('/v1/agents', auth, (req, res, next) => {
  try {
    const { name, roleHint, accountId, persona, color } = req.body ?? {};
    if (!name || !String(name).trim()) throw httpError(400, 'name is required');
    if (!accountId) throw httpError(400, 'accountId is required — every agent needs its own seat');
    const account = config.accounts.find(a => a.id === accountId);
    if (!account) throw httpError(400, `unknown accountId ${accountId} — add the seat to LUNA_ACCOUNTS first`);
    const role = String(roleHint ?? 'Specialist');
    if (!['Planner', 'Builder', 'Reviewer', 'Verifier', 'Specialist'].includes(role)) throw httpError(400, 'invalid roleHint');
    res.status(201).json(rooms.createAgent({ name, roleHint: role, accountId, persona, color }));
  } catch (err) { next(err); }
});

app.delete('/v1/agents/:id', auth, (req, res) => {
  rooms.removeAgent(req.params.id);
  res.json({ ok: true });
});

// ── rooms (team group chats) ────────────────────────────────────────────────
app.get('/v1/rooms', auth, (_req, res) => res.json(rooms.listRooms()));

app.post('/v1/rooms', auth, (req, res, next) => {
  try {
    const { name, emoji, color, memberIds, policy } = req.body ?? {};
    if (!name || !String(name).trim()) throw httpError(400, 'name is required');
    const room = rooms.createRoom({ name, emoji, color, memberIds: Array.isArray(memberIds) ? memberIds : [], policy });
    broadcast(room.id, { type: 'room:state' });
    res.status(201).json(rooms.listRooms().find(r => r.id === room.id));
  } catch (err) { next(err); }
});

app.get('/v1/rooms/:id', auth, (req, res) => {
  const full = rooms.roomFull(req.params.id);
  if (!full) return res.status(404).json({ error: 'room not found' });
  res.json(full);
});

app.delete('/v1/rooms/:id', auth, (req, res) => {
  rooms.deleteRoom(req.params.id);
  res.json({ ok: true });
});

app.post('/v1/rooms/:id/members', auth, (req, res, next) => {
  try {
    const { memberIds, agentId, remove } = req.body ?? {};
    const room = rooms.getRoom(req.params.id);
    if (!room) throw httpError(404, 'room not found');
    let next_ = room.memberAgentIds;
    if (Array.isArray(memberIds)) next_ = memberIds.map(String);
    else if (agentId) next_ = remove ? room.memberAgentIds.filter(x => x !== agentId) : [...new Set([...room.memberAgentIds, String(agentId)])];
    const updated = rooms.setMembers(req.params.id, next_);
    broadcast(req.params.id, { type: 'room:state' });
    res.json(updated);
  } catch (err) { next(err); }
});

app.post('/v1/rooms/:id/policy', auth, (req, res, next) => {
  try {
    const { policy } = req.body ?? {};
    if (!['always_proceed', 'plans_only', 'review_all'].includes(String(policy))) throw httpError(400, 'invalid policy');
    const room = rooms.getRoom(req.params.id);
    if (!room) throw httpError(404, 'room not found');
    rooms.setPolicy(req.params.id, String(policy));
    broadcast(req.params.id, { type: 'room:state' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

app.post('/v1/rooms/:id/tasks', auth, (req, res, next) => {
  try {
    const { prompt, title } = req.body ?? {};
    if (!prompt || !String(prompt).trim()) throw httpError(400, 'prompt is required');
    if (busyRoomCount() >= config.maxConcurrent) throw httpError(429, `concurrency cap reached (${config.maxConcurrent} busy rooms)`);
    const task = roomOrchestrator.startTask(req.params.id, String(prompt), title ? String(title) : undefined);
    res.status(201).json(task);
  } catch (err) { next(err); }
});

app.post('/v1/rooms/:id/decisions', auth, async (req, res, next) => {
  try {
    const { messageId, action, text } = req.body ?? {};
    if (!messageId || !action) throw httpError(400, 'messageId and action are required');
    const result = await roomOrchestrator.decide(req.params.id, String(messageId), String(action), text);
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
        const topic = msg.roomId ?? msg.missionId;
        if (topic === '*' || topic === true || msg.all) ws.missionIds.add('*');
        else if (topic) ws.missionIds.add(String(topic));
        else ws.missionIds.add('*');
        ws.send(JSON.stringify({ type: 'subscribed', topics: [...ws.missionIds] }));
      } else if (msg?.type === 'unsubscribe') {
        ws.missionIds.delete(String(msg.roomId ?? msg.missionId));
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
    seatLogins.stopAll();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}

export { server, store };
export const wsClientId = () => randomUUID();
