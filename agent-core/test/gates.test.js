process.env.LUNA_MODE = 'simulate';
process.env.LUNA_DATA_DIR = await fsMkdtemp();
process.env.LUNA_TOKEN = 'test-token';

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

async function fsMkdtemp() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'luna-gates-'));
}

const waitFor = async (cond, timeoutMs = 20_000, step = 120) => {
  const start = Date.now();
  for (;;) {
    const v = await cond();
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await new Promise(r => setTimeout(r, step));
  }
};

let MissionStore, createOrchestrator, config, dir;

before(async () => {
  dir = process.env.LUNA_DATA_DIR;
  ({ MissionStore } = await import('../src/store.js'));
  ({ createOrchestrator } = await import('../src/gates.js'));
  ({ config } = await import('../src/config.js'));
});

after(async () => { await fs.rm(dir, { recursive: true, force: true }); });

test('plans_only mission gates at the plan, then completes after approval', async () => {
  const store = await new MissionStore(dir).load();
  const events = [];
  const orch = createOrchestrator(store, (missionId, payload) => events.push({ missionId, ...payload }));
  const m = store.create({ accountId: null, prompt: 'Add a health endpoint', policy: 'plans_only' });

  await orch.kickoff(m.id);
  const gated = await waitFor(() => store.getFull(m.id).status === 'awaiting_plan_review' && store.getFull(m.id));
  const plan = gated.artifacts.find(a => a.type === 'plan');
  assert.equal(plan.status, 'pending');
  assert.equal(plan.author, 'Planner');

  const brief = gated.artifacts.find(a => a.type === 'tasklist');
  assert.ok(brief.body.includes('- [x] Plan'), 'plan checkbox ticked');

  await orch.decide(m.id, plan.id, 'approve');
  const done = await waitFor(() => ['done', 'failed'].includes(store.getFull(m.id).status) && store.getFull(m.id));
  assert.equal(done.status, 'done');
  assert.ok(done.artifacts.find(a => a.type === 'walkthrough').status === 'approved');
  assert.ok(done.artifacts.find(a => a.type === 'verification').body.toLowerCase().includes('verification'));
  assert.equal(done.progress, 100);
  assert.ok(events.some(e => e.type === 'event'), 'broadcast received events');
});

test('always_proceed runs to done without operator', async () => {
  const store = await new MissionStore(dir).load();
  const orch = createOrchestrator(store, null);
  const m = store.create({ accountId: null, prompt: 'Bump the footer year', policy: 'always_proceed' });
  await orch.kickoff(m.id);
  const done = await waitFor(() => ['done', 'failed'].includes(store.getFull(m.id).status) && store.getFull(m.id));
  assert.equal(done.status, 'done');
});

test('request changes bumps version and keeps the gate closed', async () => {
  const store = await new MissionStore(dir).load();
  const orch = createOrchestrator(store, null);
  const m = store.create({ accountId: null, prompt: 'Add a settings page', policy: 'plans_only' });
  await orch.kickoff(m.id);
  const gated = await waitFor(() => store.getFull(m.id).status === 'awaiting_plan_review' && store.getFull(m.id));
  const plan = gated.artifacts.find(a => a.type === 'plan');

  await orch.decide(m.id, plan.id, 'changes', 'Also migrate the legacy route.');
  const revised = await waitFor(() => {
    const a = store.getFull(m.id).artifacts.find(a => a.type === 'plan');
    return a.status === 'pending' && a.version === 2 ? a : null;
  });
  assert.match(revised.body, /OPERATOR FEEDBACK|feedback/i);
  assert.ok(revised.comments.some(c => c.text.includes('migrate the legacy route')));

  await orch.decide(m.id, revised.id, 'approve');
  const done = await waitFor(() => ['done', 'failed'].includes(store.getFull(m.id).status) && store.getFull(m.id));
  assert.equal(done.status, 'done');
});

test('review_all gates walkthrough and verification too', async () => {
  const store = await new MissionStore(dir).load();
  const orch = createOrchestrator(store, null);
  const m = store.create({ accountId: null, prompt: 'Tighten CSP headers', policy: 'review_all' });
  await orch.kickoff(m.id);

  const p = await waitFor(() => store.getFull(m.id).status === 'awaiting_plan_review' && store.getFull(m.id));
  await orch.decide(m.id, p.artifacts.find(a => a.type === 'plan').id, 'approve');

  const w = await waitFor(() => store.getFull(m.id).status === 'awaiting_artifact_review' && store.getFull(m.id).waitingOn === 'walkthrough' && store.getFull(m.id));
  await orch.decide(m.id, w.artifacts.find(a => a.type === 'walkthrough').id, 'approve');

  const v = await waitFor(() => store.getFull(m.id).status === 'awaiting_artifact_review' && store.getFull(m.id).waitingOn === 'verification' && store.getFull(m.id));
  await orch.decide(m.id, v.artifacts.find(a => a.type === 'verification').id, 'approve');

  const done = await waitFor(() => ['done', 'failed'].includes(store.getFull(m.id).status) && store.getFull(m.id));
  assert.equal(done.status, 'done');
});
