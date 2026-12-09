// agent-core · seat login manager — per-agent ChatGPT sign-in via `codex login --device-auth`
// Each seat (one Codex account) gets its own CODEX_HOME; the login writes auth.json there.
// The phone never sees tokens — it only sees the one-time device verification URL + user code,
// which is exactly how `codex login --device-auth` is designed to be authorized from any device.
import { spawn, execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';

const execFileP = (cmd, args, opts) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: 6000, maxBuffer: 1024 * 1024, ...opts }, (err, stdout, stderr) => {
    resolve({ err, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
  });
});

const AUTH_TTL_MS = 30_000;   // cache `codex login status` per seat
const LOGIN_TTL_MS = 10 * 60_000; // device codes expire; kill stragglers
const MAX_PENDING = 4;

export class SeatLoginManager {
  constructor() {
    this.pending = new Map(); // seatId -> { proc, startedAt, output, url, code, state, error }
    this.authCache = new Map(); // seatId -> { status, at }
    setInterval(() => this.reapExpired(), 60_000).unref();
  }

  listSeatAuth(seat) { return this.authCache.get(seat.id)?.status ?? null; }

  /** Cheap, cached probe: `codex login status` for cli seats (falls back to auth.json presence). */
  async probeAuth(seat) {
    const cached = this.authCache.get(seat.id);
    if (cached && Date.now() - cached.at < AUTH_TTL_MS) return cached.status;
    let status = 'unknown';
    if (!seat.codexHome) {
      status = seat.apiKey ? 'api_key' : 'unconfigured';
    } else {
      const pending = this.pending.get(seat.id);
      if (pending && pending.state === 'pending') {
        status = 'awaiting_login';
      } else if (await this._authJsonPresent(seat.codexHome)) {
        const r = await execFileP('codex', ['login', 'status'], { env: { ...process.env, CODEX_HOME: seat.codexHome } });
        const out = (r.stdout + '\n' + r.stderr).toLowerCase();
        if (r.err && !r.stdout && !r.stderr) status = 'authenticated'; // CLI spawn failed — presence check only
        else if (out.includes('logged in') || out.includes('authenticated')) status = 'authenticated';
        else if (out.includes('not logged in')) status = 'needs_login';
        else status = 'authenticated'; // auth.json present and CLI gave no contrary signal
      } else {
        status = 'needs_login';
      }
    }
    this.authCache.set(seat.id, { status, at: Date.now() });
    return status;
  }

  invalidate(seatId) { this.authCache.delete(seatId); }

  /** Start `codex login --device-auth` for a seat. Resolves once the CLI prints the code (or exits). */
  async startLogin(seat) {
    if (!seat.codexHome) return { status: 400, error: 'this seat has no codexHome — set one in LUNA_ACCOUNTS (each agent needs its own CODEX_HOME)' };
    const existing = this.pending.get(seat.id);
    if (existing && Date.now() - existing.startedAt < LOGIN_TTL_MS) {
      if (existing.state === 'pending') return { status: 409, error: 'a login is already pending for this seat', ...this.publicState(existing) };
      this.pending.delete(seat.id); // expired/finished — allow a fresh attempt
    } else if (existing) {
      this.pending.delete(seat.id);
    }
    if (this.pending.size >= MAX_PENDING) return { status: 429, error: `too many logins pending (${MAX_PENDING}) — finish or cancel one first` };

    await fs.mkdir(seat.codexHome, { recursive: true });
    const session = {
      proc: null, startedAt: Date.now(), output: '', url: null, code: null,
      state: 'pending', error: null
    };
    let resolveSettle;
    const settled = new Promise(r => { resolveSettle = r; });
    let child;
    try {
      child = spawn('codex', ['login', '--device-auth'], {
        env: { ...process.env, CODEX_HOME: seat.codexHome, NO_COLOR: '1' },
        stdio: ['ignore', 'pipe', 'pipe']
      });
    } catch (err) {
      return { status: 502, error: `could not start codex CLI — ${String(err?.message ?? err)}. Install @openai/codex on this server.` };
    }
    session.proc = child;
    this.pending.set(seat.id, session);
    this.invalidate(seat.id);

    let sawUrl = false;
    const onData = (chunk) => {
      const text = String(chunk);
      session.output = (session.output + text).slice(-4096);
      if (!session.url) {
        const m = text.match(/https?:\/\/[^\s"'<>)]+/) ?? session.output.match(/https?:\/\/[^\s"'<>)]+/);
        if (m) { session.url = m[0]; sawUrl = true; }
      }
      if (!session.code) {
        const labeled = text.match(/(?:user\s*code|code|enter)[:\s-]*([A-Z0-9]{4,5}[-\s][A-Z0-9]{4,5})/i);
        const shape = text.match(/\b([A-Z0-9]{4,5}-[A-Z0-9]{4,5})\b/);
        const any = (labeled || shape)?.[1] ?? null;
        if (any) session.code = any.replace(/\s/g, '-');
      }
      if (session.url && session.code && !settled.resolved) { settled.resolved = true; resolveSettle('code'); }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (err) => { session.state = 'failed'; session.error = `codex CLI failed: ${err.message}`; resolveSettle('error'); });
    child.on('close', async (code) => {
      if (session.state === 'pending') {
        const ok = code === 0 && (await this._authJsonPresent(seat.codexHome));
        session.state = ok ? 'authenticated' : 'failed';
        if (!ok) session.error = session.error ?? (sawUrl ? 'authorization did not complete' : this.tail(session.output) || `codex exited with code ${code}`);
      }
      this.invalidate(seat.id);
      resolveSettle('done');
    });

    const winner = await Promise.race([settled, new Promise(r => setTimeout(() => r('timeout'), 15_000))]);
    if (session.state === 'pending') {
      if (session.url) return { status: 201, ...this.publicState(session) };
      if (winner === 'timeout') return { status: 202, state: 'pending', message: 'login process is running but has not printed a code yet — check again shortly', outputTail: this.tail(session.output) };
      return { status: 502, error: session.error ?? this.tail(session.output) ?? 'codex did not produce a device code' };
    }
    if (session.state === 'authenticated') return { status: 200, state: 'authenticated', message: 'already signed in' };
    return { status: 502, error: session.error ?? 'login failed' };
  }

  /** Current state of a seat's login (used by the phone's polling loop). */
  async loginState(seat) {
    const session = this.pending.get(seat.id);
    if (!session) {
      const status = await this.probeAuth(seat);
      return { state: status === 'authenticated' ? 'authenticated' : status === 'awaiting_login' ? 'pending' : status };
    }
    if (session.state === 'authenticated') return { state: 'authenticated' };
    if (session.state === 'failed') return { state: 'failed', error: session.error, outputTail: this.tail(session.output) };
    return { state: 'pending', ...this.publicState(session), outputTail: session.url ? undefined : this.tail(session.output) };
  }

  async cancelLogin(seatId) {
    const session = this.pending.get(seatId);
    if (session?.proc) { try { session.proc.kill('SIGTERM'); } catch { /* already gone */ } }
    this.pending.delete(seatId);
    this.invalidate(seatId);
    return true;
  }

  reapExpired() {
    for (const [id, s] of this.pending) {
      if (Date.now() - s.startedAt > LOGIN_TTL_MS) {
        if (s.proc) { try { s.proc.kill('SIGKILL'); } catch { /* ignore */ } }
        this.pending.delete(id);
        this.invalidate(id);
      }
    }
  }

  stopAll() {
    for (const [, s] of this.pending) { try { s.proc?.kill('SIGKILL'); } catch { /* ignore */ } }
    this.pending.clear();
  }

  async _authJsonPresent(dir) {
    try { const st = await fs.stat(path.join(dir, 'auth.json')); return st.size >= 0; } catch { return false; }
  }

  publicState(s) {
    return { state: s.state, verificationUri: s.url ?? null, userCode: s.code ?? null, startedAt: s.startedAt };
  }

  tail(text) { return text ? text.trim().slice(-300) : ''; }
}
