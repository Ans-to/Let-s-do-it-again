// agent-core · end-to-end smoke — boots the real server, speaks HTTP + WS like the Android app will
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import process from 'node:process';

const PORT = 8791;
const TOKEN = 'smoke-secret-token';
const base = `http://127.0.0.1:${PORT}`;
const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'luna-smoke-'));

const child = spawn(process.execPath, ['src/server.js'], {
  env: {
    ...process.env,
    PORT: String(PORT),
    HOST: '127.0.0.1',
    LUNA_TOKEN: TOKEN,
    LUNA_MODE: 'simulate',
    LUNA_DATA_DIR: dataDir,
    LUNA_ACCOUNTS: JSON.stringify([
      { id: 'acc-personal', label: 'Primary · Personal', email: 'me@personal.dev', plan: 'ChatGPT Pro', codexHome: '/tmp/nonexistent-codex-home' },
      { id: 'acc-sandbox', label: 'Studio · Sandbox', email: 'sandbox@studio.io', plan: 'ChatGPT Plus' }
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
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* keep raw */ }
  return { status: res.status, json, text };
};
const waitForHealth = async () => {
  for (let i = 0; i < 40; i++) {
    try { const r = await req('GET', '/health', null, false); if (r.status === 200) return; } catch { /* not up yet */ }
    await wait(150);
  }
  throw new Error('server did not become healthy');
};

let failures = 0;
const check = (name, cond) => { console.log(`${cond ? '✅' : '❌'} ${name}`); if (!cond) failures++; };

try {
  await waitForHealth();

  // auth is enforced
  const noAuth = await req('GET', '/v1/accounts', null, false);
  check('rejects unauthenticated /v1/accounts (401)', noAuth.status === 401);

  const accounts = await req('GET', '/v1/accounts');
  check('lists 2 accounts with public shape', accounts.status === 200 && accounts.json.length === 2);
  check('no secrets leak in account payload', !JSON.stringify(accounts.json).includes('nonexistent-codex-home'));

  // create a mission (plans_only) — the WS client watches it live
  const { WebSocket } = await import('ws');
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/v1/ws`, { headers: { Authorization: `Bearer ${TOKEN}` } });
  const wsTypes = new Set();
  await new Promise((resolve, reject) => {
    ws.on('open', resolve);
    ws.on('error', reject);
    ws.on('message', raw => { try { const msg = JSON.parse(String(raw)); wsTypes.add(msg.type); } catch { /* ignore */ } });
    setTimeout(() => reject(new Error('ws open timeout')), 5000);
  });
  ws.send(JSON.stringify({ type: 'subscribe', missionId: '*' }));

  const created = await req('POST', '/v1/missions', {
    accountId: 'acc-personal',
    prompt: 'Add rate limiting to the public API and write tests for it',
    title: 'API rate limiting',
    policy: 'plans_only'
  });
  check('mission created (201)', created.status === 201 && !!created.json.id);
  const missionId = created.json.id;

  // wait for the plan gate
  let detail;
  for (let i = 0; i < 60; i++) {
    const r = await req('GET', `/v1/missions/${missionId}`);
    detail = r.json;
    if (detail.status === 'awaiting_plan_review' || detail.status === 'failed') break;
    await wait(200);
  }
  check('reached plan gate (awaiting_plan_review)', detail.status === 'awaiting_plan_review');
  const plan = detail.artifacts.find(a => a.type === 'plan');
  check('plan artifact pending at gate', !!plan && plan.status === 'pending');

  // approve the plan; mission should run to done
  const decision = await req('POST', `/v1/missions/${missionId}/decision`, { artifactId: plan.id, action: 'approve' });
  check('approve decision accepted', decision.status === 200);

  for (let i = 0; i < 60; i++) {
    const r = await req('GET', `/v1/missions/${missionId}`);
    detail = r.json;
    if (detail.status === 'done' || detail.status === 'failed') break;
    await wait(200);
  }
  check('mission done after approval', detail.status === 'done');
  check('walkthrough artifact captured with diff section', detail.artifacts.some(a => a.type === 'walkthrough' && a.body.includes('Diffstat')));
  check('verification artifact present', detail.artifacts.some(a => a.type === 'verification'));
  check('brief checklist all ticked', detail.artifacts.find(a => a.type === 'tasklist').body.includes('- [ ]') === false);
  check('live terminal events streamed', detail.events.length > 5);
  check('ws client saw event frames', [...wsTypes].some(t => t === 'event'));

  // 401 for bad token on decision
  const badAuth = await fetch(`${base}/v1/missions/${missionId}/decision`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer wrong' }, body: '{}' });
  check('bad token rejected (401)', badAuth.status === 401);

  ws.close();
  console.log(failures === 0 ? '\nSMOKE: ALL CHECKS PASSED' : `\nSMOKE: ${failures} CHECK(S) FAILED`);
} catch (err) {
  console.error('SMOKE ERROR:', err);
  failures++;
} finally {
  child.kill('SIGTERM');
  await fs.rm(dataDir, { recursive: true, force: true });
}
process.exit(failures === 0 ? 0 : 1);
