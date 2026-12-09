process.env.LUNA_MODE = 'simulate';
process.env.LUNA_DATA_DIR = await mkdtemp();
process.env.LUNA_TOKEN = 'rooms-test-token';
process.env.LUNA_ACCOUNTS = JSON.stringify([
  { id: 'seat-1', label: 'Personal', plan: 'ChatGPT Pro' },
  { id: 'seat-2', label: 'Sandbox', plan: 'ChatGPT Plus' },
  { id: 'seat-3', label: 'Work', plan: 'Enterprise' }
]);

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

async function mkdtemp() { return fs.mkdtemp(path.join(os.tmpdir(), 'luna-rooms-')); }

const waitFor = async (cond, timeoutMs = 30_000, step = 150) => {
  const start = Date.now();
  for (;;) {
    const v = await cond();
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await new Promise(r => setTimeout(r, step));
  }
};

let rooms, orchestrator;
let RoomStore, createRoomOrchestrator;
const dataDir = process.env.LUNA_DATA_DIR;

before(async () => {
  ({ RoomStore } = await import('../src/rooms.js'));
  ({ createRoomOrchestrator } = await import('../src/roomloop.js'));
  rooms = await new RoomStore(dataDir).load();
  orchestrator = createRoomOrchestrator(rooms, null);
});

after(async () => { await rooms?.whenIdle?.(); await fs.rm(dataDir, { recursive: true, force: true }); });

test('seeded seats spawn a demo roster with one agent per account', () => {
  const agents = rooms.listAgents();
  assert.ok(agents.length >= 3, 'agents seeded from accounts');
  assert.ok(agents.every(a => a.accountId), 'every agent bound to an account');
});

test('unlimited agents can share one room — seats are the only limit', () => {
  const ids = rooms.listAgents().map(a => a.id);
  const extra = Array.from({ length: 6 }, (_, i) => rooms.createAgent({ name: `Spec ${i + 1}`, roleHint: 'Specialist', accountId: 'seat-2' }).id);
  const room = rooms.createRoom({ name: 'Full squad', memberIds: [...ids, ...extra], policy: 'always_proceed' });
  assert.equal(room.memberAgentIds.length, ids.length + 6);
});

test('plans_only room: plan gate opens, operator approval drives to done', async () => {
  const agents = rooms.listAgents();
  const planner = agents.find(a => a.roleHint === 'Planner');
  const builder = agents.find(a => a.roleHint === 'Builder');
  const reviewer = agents.find(a => a.roleHint === 'Reviewer');
  const verifier = agents.find(a => a.roleHint === 'Verifier');
  const room = rooms.createRoom({ name: 'Gate testers', memberIds: [planner.id, builder.id, reviewer.id, verifier.id], policy: 'plans_only' });

  orchestrator.startTask(room.id, 'Add a /health endpoint with a unit test');
  const gated = await waitFor(() => rooms.getTask(room.id)?.status === 'awaiting_plan_review' && rooms.getTask(room.id));
  assert.equal(gated.phase, 'build');

  const msgs = rooms.listMessages(room.id);
  const planMsg = msgs.findLast(m => m.artifact?.type === 'plan');
  assert.ok(planMsg, 'plan artifact message exists');
  assert.equal(planMsg.artifact.status, 'pending');
  assert.ok(msgs.some(m => m.authorKind === 'operator' && m.text.includes('/health')), 'operator task posted');

  // request changes → revised plan, still at the gate
  await orchestrator.decide(room.id, planMsg.id, 'changes', 'Also rate-limit it.');
  const revised = await waitFor(() => {
    const m = rooms.listMessages(room.id).findLast(x => x.artifact?.type === 'plan');
    return m?.artifact?.status === 'pending' && m.artifact.version >= 2 ? m : null;
  });
  assert.ok(revised.artifact.comments.some(c => c.text.includes('rate-limit')));

  await orchestrator.decide(room.id, revised.id, 'approve');
  const done = await waitFor(() => ['done', 'failed'].includes(rooms.getTask(room.id)?.status) && rooms.getTask(room.id), 40_000);
  assert.equal(done.status, 'done');

  const final = rooms.listMessages(room.id);
  const walk = final.findLast(m => m.artifact?.type === 'walkthrough');
  assert.ok(walk.artifact.body.includes('Diffstat'), 'walkthrough carries the diff evidence');
  assert.ok(final.some(m => m.artifact?.type === 'verification'), 'verification artifact posted');
  assert.ok(final.some(m => m.kind === 'review'), 'reviewer spoke in thread');
});

test('Always Proceed runs the whole loop without the operator', async () => {
  const agents = rooms.listAgents();
  const room = rooms.createRoom({
    name: 'Auto squad',
    memberIds: ['Planner', 'Builder', 'Reviewer', 'Verifier'].map(r => agents.find(a => a.roleHint === r).id),
    policy: 'always_proceed'
  });
  orchestrator.startTask(room.id, 'Bump the marketing footer copyright');
  const done = await waitFor(() => ['done', 'failed'].includes(rooms.getTask(room.id)?.status) && rooms.getTask(room.id), 40_000);
  assert.equal(done.status, 'done');
});

test('review_all gates walkthrough and verification as chat decisions', async () => {
  const agents = rooms.listAgents();
  const room = rooms.createRoom({
    name: 'Strict squad',
    memberIds: ['Planner', 'Builder', 'Reviewer', 'Verifier'].map(r => agents.find(a => a.roleHint === r).id),
    policy: 'review_all'
  });
  orchestrator.startTask(room.id, 'Tighten CSP headers on the marketing site');

  const planGate = await waitFor(() => rooms.getTask(room.id)?.status === 'awaiting_plan_review' && rooms.getTask(room.id));
  const planMsg = rooms.listMessages(room.id).findLast(m => m.artifact?.type === 'plan');
  await orchestrator.decide(room.id, planMsg.id, 'approve');

  const walkGate = await waitFor(() => rooms.getTask(room.id)?.status === 'awaiting_artifact_review' && rooms.getTask(room.id).phase === 'verify' && rooms.getTask(room.id));
  const walkMsg = rooms.listMessages(room.id).findLast(m => m.artifact?.type === 'walkthrough');
  await orchestrator.decide(room.id, walkMsg.id, 'approve');

  const verifyGate = await waitFor(() => rooms.getTask(room.id)?.status === 'awaiting_artifact_review' && rooms.getTask(room.id).phase === 'done' && rooms.getTask(room.id));
  const verMsg = rooms.listMessages(room.id).findLast(m => m.artifact?.type === 'verification');
  await orchestrator.decide(room.id, verMsg.id, 'approve');

  const done = await waitFor(() => ['done', 'failed'].includes(rooms.getTask(room.id)?.status) && rooms.getTask(room.id));
  assert.equal(done.status, 'done');
});
