// Per-seat device-auth login — tested against a deterministic stub `codex` binary on PATH.
// The stub mimics the real CLI contract: prints the verification URL + code, then exits 0
// once auth.json appears in CODEX_HOME (i.e. after the operator authorizes in the browser).
process.env.LUNA_MODE = 'simulate';
process.env.LUNA_DATA_DIR = await mkdtemp();
process.env.LUNA_TOKEN = 'seats-test-token';

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

async function mkdtemp() { return fs.mkdtemp(path.join(os.tmpdir(), 'luna-seats-')); }

const waitFor = async (cond, timeoutMs = 10_000, step = 100) => {
  const start = Date.now();
  for (;;) {
    const v = await cond();
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await new Promise(r => setTimeout(r, step));
  }
};

const tmp = process.env.LUNA_DATA_DIR;
const stubBin = path.join(tmp, 'bin');
const codexHome = path.join(tmp, 'codex-home-personal');

before(async () => {
  await fs.mkdir(stubBin, { recursive: true });
  await fs.mkdir(codexHome, { recursive: true });
  const stub = `#!/bin/bash
if [ "$1" = "login" ] && [ "$2" = "status" ]; then
  if [ -f "$CODEX_HOME/auth.json" ]; then echo "Logged in"; else echo "Not logged in"; fi
  exit 0
fi
if [ "$1" = "login" ] && [ "$2" = "--device-auth" ]; then
  echo "To sign in, open this URL in your browser:"
  echo "https://auth.openai.com/codex/device"
  echo "Enter the code: WXYZ-1234"
  for i in $(seq 1 150); do
    if [ -f "$CODEX_HOME/auth.json" ]; then echo "authenticated"; exit 0; fi
    sleep 0.1
  done
  exit 1
fi
echo "stub codex: unexpected args $@" >&2
exit 2
`;
  await fs.writeFile(path.join(stubBin, 'codex'), stub, { mode: 0o755 });
  process.env.PATH = `${stubBin}:${process.env.PATH}`;
});

after(async () => { await fs.rm(tmp, { recursive: true, force: true }); });

let SeatLoginManager;
before(async () => { ({ SeatLoginManager } = await import('../src/seats.js')); });

const seat = () => ({ id: 'seat-personal', label: 'Personal', plan: 'ChatGPT Pro', codexHome, apiKey: null, baseUrl: '' });

test('device-auth login: code is surfaced, authorization flips the seat to authenticated', async () => {
  const mgr = new SeatLoginManager();
  const started = await mgr.startLogin(seat());
  assert.equal(started.status, 201, JSON.stringify(started));
  assert.match(started.verificationUri ?? '', /^https:\/\/auth\.openai\.com\//);
  assert.match(started.userCode ?? '', /^WXYZ-1234$/);

  // second start while one is pending → 409
  const dup = await mgr.startLogin(seat());
  assert.equal(dup.status, 409);

  // pending until the "browser" authorization lands
  const pre = await mgr.loginState(seat());
  assert.equal(pre.state, 'pending');

  await fs.writeFile(path.join(codexHome, 'auth.json'), '{"access_token":"stub"}');
  const done = await waitFor(async () => {
    const st = await mgr.loginState(seat());
    return st.state === 'authenticated' ? st : null;
  });
  assert.equal(done.state, 'authenticated');

  assert.equal(await mgr.probeAuth(seat()), 'authenticated');
  mgr.stopAll();
});

test('a seat without codexHome is rejected with a clear error', async () => {
  const mgr = new SeatLoginManager();
  const res = await mgr.startLogin({ id: 'seat-legacy', label: 'Legacy', codexHome: null, apiKey: null });
  assert.equal(res.status, 400);
  assert.match(res.error, /codexHome/);
  mgr.stopAll();
});

test('cancelling a pending login clears it', async () => {
  const mgr = new SeatLoginManager();
  await fs.rm(path.join(codexHome, 'auth.json'), { force: true });
  const started = await mgr.startLogin(seat());
  assert.equal(started.status, 201);
  await mgr.cancelLogin('seat-personal');
  const st = await mgr.loginState(seat());
  assert.notEqual(st.state, 'pending');
  mgr.stopAll();
});
