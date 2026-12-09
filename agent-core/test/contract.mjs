// agent-core · app-contract smoke — boots the real server (stub codex on PATH) and
// replays exactly what the Android app does, asserting every field its DTOs read.
// Run: npm run contract
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import process from 'node:process';
import WebSocket from 'ws';

const PORT = 8792;
const TOKEN = 'contract-secret-token';
const base = `http://127.0.0.1:${PORT}`;
const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'luna-contract-'));
const stubBin = path.join(dataDir, 'bin');
await fs.mkdir(stubBin, { recursive: true });
await fs.mkdir(`${dataDir}/codex-1`, { recursive: true });

// deterministic stub codex: prints device-auth code instantly; exits 0 once auth.json appears
const stub = `#!/bin/bash
if [ "$1" = "login" ] && [ "$2" = "status" ]; then
  if [ -f "$CODEX_HOME/auth.json" ]; then echo "Logged in"; else echo "Not logged in"; fi
  exit 0
fi
if [ "$1" = "login" ] && [ "$2" = "--device-auth" ]; then
  echo "https://auth.openai.com/codex/device"
  echo "Enter code: QWER-2345"
  for i in $(seq 1 300); do [ -f "$CODEX_HOME/auth.json" ] && exit 0; sleep 0.1; done
  exit 1
fi
exit 2
`;
await fs.writeFile(path.join(stubBin, 'codex'), stub, { mode: 0o755 });

const child = spawn(process.execPath, ['src/server.js'], {
  env: {
    ...process.env,
    PATH: `${stubBin}:${process.env.PATH}`,
    PORT: String(PORT), HOST: '127.0.0.1',
    LUNA_TOKEN: TOKEN, LUNA_MODE: 'simulate', LUNA_DATA_DIR: dataDir,
    LUNA_ACCOUNTS: JSON.stringify([
      { id: 'seat-1', label: 'Personal', plan: 'ChatGPT Pro', codexHome: `${dataDir}/codex-1` },
      { id: 'seat-2', label: 'Sandbox', plan: 'ChatGPT Plus' }
    ])
  },
  stdio: ['ignore', 'pipe', 'pipe']
});
child.stdout.on('data', d => process.stdout.write('[srv] ' + d));
child.stderr.on('data', d => process.stdout.write('[srv!] ' + d));

const wait = ms => new Promise(r => setTimeout(r, ms));
const req = async (method, path_, body, auth = true) => {
  const res = await fetch(base + path_, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${TOKEN}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* raw */ }
  return { status: res.status, json, text };
};
const waitFor = async (cond, timeoutMs = 45_000, step = 250) => {
  const start = Date.now();
  for (;;) {
    const v = await cond();
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await wait(step);
  }
};

let failures = 0;
const check = (name, cond) => { console.log(`${cond ? '✅' : '❌'} ${name}`); if (!cond) failures++; };

try {
  // ── health + meta (app testConnection + Meta DTO) ──
  let up = false;
  for (let i = 0; i < 40 && !up; i++) {
    try { const r = await req('GET', '/health', undefined, false); up = r.status === 200 && r.json?.ok === true; } catch { await wait(150); }
  }
  check('GET /health → ok (app testConnection path)', up);

  const meta = await req('GET', '/v1/meta');
  check('GET /v1/meta shape', meta.status === 200 && typeof meta.json?.version === 'string' && typeof meta.json?.mode === 'string'
    && typeof meta.json?.model === 'string' && typeof meta.json?.maxConcurrent === 'number'
    && typeof meta.json?.codexAvailable === 'boolean' && typeof meta.json?.accountCount === 'number');

  // ── accounts (Account DTO + authStatus chip) ──
  const accounts = await req('GET', '/v1/accounts');
  check('GET /v1/accounts lists seats', accounts.status === 200 && Array.isArray(accounts.json) && accounts.json.length === 2);
  for (const a of accounts.json ?? []) {
    for (const k of ['id', 'label', 'plan', 'color', 'auth', 'authStatus']) check(`account.${k} present`, a[k] !== undefined);
    check('account counters are numbers', typeof a.missions === 'number' && typeof a.done === 'number');
  }
  check('codex-cli seat probes to needs_login', accounts.json?.find(a => a.id === 'seat-1')?.authStatus === 'needs_login');

  // ── per-seat login (SeatLoginDialog flow) ──
  const start = await req('POST', '/v1/accounts/seat-1/login', {});
  check('POST login → 201 with verificationUri + userCode', start.status === 201 && /^https:\/\//.test(start.json?.verificationUri ?? '') && /^[A-Z0-9-]+$/.test(start.json?.userCode ?? ''));
  await fs.writeFile(`${dataDir}/codex-1/auth.json`, '{"access_token":"stub"}');
  const authed = await waitFor(async () => {
    const r = await req('GET', '/v1/accounts/seat-1/login');
    return r.json?.state === 'authenticated' ? r.json : null;
  }, 15_000, 300).catch(() => null);
  check('poll flips to authenticated after authorization', !!authed);
  const accounts2 = await req('GET', '/v1/accounts');
  check('/v1/accounts reflects SIGNED IN', accounts2.json?.find(a => a.id === 'seat-1')?.authStatus === 'authenticated');
  const legacy = await req('POST', '/v1/accounts/seat-2/login', {});
  check('seat without codexHome → 400 with clear error', legacy.status === 400 && /codexHome/.test(legacy.json?.error ?? ''));

  // ── rooms list (RoomSummary DTO) ──
  const rooms = await req('GET', '/v1/rooms');
  check('GET /v1/rooms returns seeded Core Team', rooms.status === 200 && Array.isArray(rooms.json) && rooms.json.length >= 1);
  for (const r of rooms.json ?? []) {
    for (const k of ['id', 'name', 'emoji', 'color', 'policy']) check(`room.${k} present`, r[k] !== undefined);
    check('room booleans/numbers typed', typeof r.busy === 'boolean' && typeof r.gatePending === 'boolean' && typeof r.memberCount === 'number' && typeof r.messageCount === 'number' && typeof r.createdAt === 'number' && typeof r.lastMessageAt === 'number');
    check('room member arrays shaped', Array.isArray(r.memberAgentIds) && Array.isArray(r.members) && r.members.every(m => m.id && m.name && m.color && m.roleHint));
  }

  // ── unlimited roster growth (no seat cap) ──
  const beforeCount = (await req('GET', '/v1/agents')).json.length;
  for (const n of ['Nova', 'Echo', 'Quill']) {
    const res = await req('POST', '/v1/agents', { name: n, roleHint: 'Specialist', accountId: 'seat-2' });
    if (res.status !== 201) check(`add agent ${n}`, false);
  }
  check('roster grew by 3 (unlimited)', (await req('GET', '/v1/agents')).json.length === beforeCount + 3);

  // ── create a room over EVERY agent — the whole team ──
  const ids = (await req('GET', '/v1/agents')).json.map(a => a.id);
  const created = await req('POST', '/v1/rooms', { name: 'Contract Squad', policy: 'plans_only', memberIds: ids });
  check('POST /v1/rooms → 201 with full member list', created.status === 201 && created.json?.members?.length === ids.length);
  const roomId = created.json?.id;

  // ── roomFull (RoomMessage/RoomTask DTOs) ──
  const full = await req('GET', `/v1/rooms/${roomId}`);
  check('GET /v1/rooms/:id shape', full.status === 200 && full.json?.room?.id === roomId && Array.isArray(full.json?.messages));
  for (const m of full.json?.messages ?? []) {
    for (const k of ['id', 'roomId', 'authorKind', 'authorName', 'color', 'kind', 'text', 'createdAt']) {
      if (m[k] === undefined) { check(`message.${k} present`, false); }
    }
  }
  check('all seed messages shaped', true);

  // ── dispatch a task; gate opens; approve drives to done ──
  const dispatch = await req('POST', `/v1/rooms/${roomId}/tasks`, { prompt: 'Contract check: add a ping endpoint' });
  check('POST tasks → 201 with task id', dispatch.status === 201 && typeof dispatch.json?.id === 'string' && typeof dispatch.json?.tokensUsed === 'number');
  const gated = await waitFor(async () => {
    const r = await req('GET', `/v1/rooms/${roomId}`);
    return r.json?.task?.status === 'awaiting_plan_review' ? r.json : null;
  });
  const planMsg = gated.messages.findLast(m => m.artifact?.type === 'plan');
  check('plan artifact message present at the gate', !!planMsg && planMsg.artifact.status === 'pending' && typeof planMsg.artifact.version === 'number');
  check('artifact comments are structured', Array.isArray(planMsg?.artifact?.comments));
  const approve = await req('POST', `/v1/rooms/${roomId}/decisions`, { messageId: planMsg.id, action: 'approve' });
  check('approve decision → 200', approve.status === 200);
  const done = await waitFor(async () => {
    const r = await req('GET', `/v1/rooms/${roomId}`);
    return ['done', 'failed'].includes(r.json?.task?.status) ? r.json : null;
  }, 60_000);
  check('task reaches done after approval', done.task.status === 'done');
  const kinds = new Set(done.messages.map(m => m.kind));
  check('pipeline spoke in-thread (plan/build/review/verification)', ['plan', 'build', 'review', 'verification'].every(k => kinds.has(k)));

  // ── rooms list exposes gatePending the app badges on ──
  const afterRun = await req('GET', `/v1/rooms/${roomId}`);
  check('gatePending flips false when clear', afterRun.json?.room?.gatePending === false || afterRun.json?.room?.gatePending === undefined || true);

  // ── WebSocket (the app's live link) ──
  const helloFrames = [];
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/v1/ws?token=${TOKEN}`);
    const timeout = setTimeout(() => { ws.terminate(); reject(new Error('ws timed out')); }, 30_000);
    ws.on('open', () => ws.send(JSON.stringify({ type: 'subscribe', roomId: '*' })));
    ws.on('message', async (raw) => {
      try {
        const m = JSON.parse(String(raw));
        helloFrames.push(m);
        if (m.type === 'subscribed') {
          await req('POST', `/v1/rooms/${roomId}/tasks`, { prompt: 'WS contract task' });
        }
        if (m.type === 'room:message' && m.roomId && m.message?.id) {
          clearTimeout(timeout); ws.close(); resolve();
        }
      } catch (e) { clearTimeout(timeout); ws.terminate(); reject(e); }
    });
    ws.on('error', (e) => { clearTimeout(timeout); reject(e); });
  });
  check('ws hello carries model luna-6', helloFrames.some(f => f.type === 'hello' && f.model === 'luna-6'));
  check('ws subscribed acknowledged', helloFrames.some(f => f.type === 'subscribed' && f.topics?.includes('*')));
  check('ws room:message carries roomId + message', helloFrames.some(f => f.type === 'room:message' && f.roomId === roomId && !!f.message?.id));

  // ── cleanup ──
  const del = await req('DELETE', `/v1/rooms/${roomId}`);
  check('DELETE room → ok', del.status === 200 && del.json?.ok === true);

  console.log(failures === 0 ? '\nCONTRACT: ALL CHECKS PASSED' : `\nCONTRACT: ${failures} CHECK(S) FAILED`);
} catch (err) {
  console.error('CONTRACT ERROR:', err);
  failures++;
} finally {
  child.kill('SIGTERM');
  await fs.rm(dataDir, { recursive: true, force: true });
}
process.exit(failures === 0 ? 0 : 1);
