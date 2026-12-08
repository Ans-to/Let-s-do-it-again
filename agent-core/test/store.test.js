import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { MissionStore } from '../src/store.js';

let dir;
before(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'luna-store-')); });
after(async () => { await fs.rm(dir, { recursive: true, force: true }); });

test('mission lifecycle persists to disk', async () => {
  const store = await new MissionStore(dir).load();
  const m = store.create({ accountId: 'acc-1', prompt: 'Add a dark mode toggle', policy: 'plans_only' });
  await store.emit(m.id, { role: 'Planner', level: 'info', text: 'hello' });
  await store.addArtifact(m.id, { type: 'plan', title: 'Plan', body: '## Plan', status: 'pending' });
  const artifact = store.getFull(m.id).artifacts[0];
  await store.patchArtifact(m.id, artifact.id, { status: 'approved', version: 2 });

  const reloaded = await new MissionStore(dir).load();
  const got = reloaded.getFull(m.id);
  assert.equal(got.prompt, 'Add a dark mode toggle');
  assert.equal(got.events.length, 2); // creation event + hello
  assert.equal(got.artifacts[0].status, 'approved');
  assert.equal(got.artifacts[0].version, 2);
  const summary = reloaded.list()[0];
  assert.ok(summary.eventCount >= 2);
  assert.equal(summary.events, undefined, 'summary must not leak the event buffer');
});
