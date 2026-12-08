// agent-core · Codex CLI adapter — drives `codex exec` per account, captures output, applies gates
import { spawn, execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { config } from './config.js';

const execFileP = promisify(execFile);

export async function codexAvailable() {
  try { await execFileP('codex', ['--version']); return true; } catch { return false; }
}

function accountEnv(account) {
  const env = { ...process.env, NO_COLOR: '1' };
  if (account.codexHome) env.CODEX_HOME = account.codexHome;
  // Codex CLI can also authenticate headlessly with an API key
  if (account.apiKey) env.OPENAI_API_KEY = account.apiKey;
  return env;
}

/** Provision an isolated workspace for a mission (empty git repo) unless one is configured. */
export async function provisionWorkspace(dataDir, workspaceRoot, missionId) {
  if (workspaceRoot) {
    const stat = await fs.stat(workspaceRoot).catch(() => null);
    if (!stat?.isDirectory()) throw new Error(`LUNA_WORKSPACE ${workspaceRoot} is not a directory`);
    return { dir: workspaceRoot, ephemeral: false };
  }
  if (!config.sandboxPerMission) return { dir: path.join(dataDir, 'workspace'), ephemeral: false };
  const dir = path.join(dataDir, 'workspaces', missionId);
  await fs.mkdir(dir, { recursive: true });
  const git = (args) => execFileP('git', args, { cwd: dir }).catch(() => {});
  await git(['init', '-q']);
  await fs.writeFile(path.join(dir, 'README.md'), `# Mission ${missionId}\n\nProvisioned by Luna Command agent-core.\n`);
  await git(['add', '-A']);
  await git(['-c', 'user.email=luna@agent-core.local', '-c', 'user.name=Luna Agent Core', 'commit', '-qm', 'chore: provision workspace']);
  return { dir, ephemeral: true };
}

export async function workspaceDiff(dir) {
  try {
    await execFileP('git', ['add', '-A'], { cwd: dir });
    const { stdout } = await execFileP('git', ['diff', '--cached', '--stat', 'HEAD'], { cwd: dir, maxBuffer: 8 * 1024 * 1024 });
    const { stdout: full } = await execFileP('git', ['diff', '--cached', 'HEAD'], { cwd: dir, maxBuffer: 16 * 1024 * 1024 });
    return { stat: stdout.trim(), diff: full };
  } catch {
    return { stat: '', diff: '' };
  }
}

/** Run one Codex phase. Streams events through onEvent(role, level, text). Resolves { text, ok, error? } */
export async function runCodexPhase({ account, prompt, cwd, onEvent, signal }) {
  const mode = config.mode;

  if (mode === 'simulate') {
    onEvent('codex', 'info', `SIMULATED phase (LUNA_MODE=simulate) — model ${config.model}, account ${account?.label ?? 'unbound'}`);
    await tick(350);
    onEvent('codex', 'tool', 'scan_workspace · read manifest, entry points, tests');
    await tick(500);
    onEvent('codex', 'tool', 'apply_change · slice 1/2');
    await tick(500);
    onEvent('codex', 'tool', 'apply_change · slice 2/2');
    await tick(350);
    const text = [
      `## Simulated Codex ${config.model} output`,
      ``,
      `Prompt was:`,
      ``,
      '> ' + prompt.replace(/\n/g, '\n> '),
      ``,
      `This phase was simulated locally (no live model call was made). Set LUNA_MODE=cli on a`,
      `server with the codex CLI installed and signed in — or LUNA_MODE=api with an API key —`,
      `to produce real output.`
    ].join('\n');
    onEvent('codex', 'ok', 'simulated phase complete');
    return { text, ok: true, simulated: true };
  }

  if (mode === 'api') {
    if (!account?.apiKey) {
      const msg = 'LUNA_MODE=api but account has no apiKey configured';
      onEvent('codex', 'error', msg);
      return { text: '', ok: false, error: msg };
    }
    onEvent('codex', 'info', `API phase · ${config.model} · account ${account.label}`);
    try {
      const res = await fetch(account.baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${account.apiKey}` },
        body: JSON.stringify({
          model: config.model,
          temperature: 0.2,
          messages: [
            { role: 'system', content: 'You are a senior software engineer working under Luna Command. Output markdown only, no preamble.' },
            { role: 'user', content: prompt }
          ]
        }),
        signal
      });
      const raw = await res.text();
      if (!res.ok) {
        const snippet = raw.slice(0, 400);
        onEvent('codex', 'error', `HTTP ${res.status} from provider — ${snippet}`);
        return { text: '', ok: false, error: `HTTP ${res.status}` };
      }
      const data = JSON.parse(raw);
      const text = data?.choices?.[0]?.message?.content ?? '';
      onEvent('codex', 'ok', `phase complete · ${data?.usage?.total_tokens ?? '?'} tokens`);
      return { text, ok: true, simulated: false, tokens: data?.usage?.total_tokens ?? 0 };
    } catch (err) {
      const msg = err?.message ?? String(err);
      onEvent('codex', 'error', `provider call failed — ${msg}`);
      return { text: '', ok: false, error: msg };
    }
  }

  // ── cli mode: spawn the real Codex CLI ──
  if (!(await codexAvailable())) {
    const msg = '`codex` CLI not found on this host. Install it (e.g. `npm i -g @openai/codex`), sign in per account (CODEX_HOME or `codex login`), or set LUNA_MODE=api|simulate.';
    onEvent('codex', 'error', msg);
    return { text: '', ok: false, error: msg };
  }
  if (!account) {
    const msg = 'mission has no bound account';
    onEvent('codex', 'error', msg);
    return { text: '', ok: false, error: msg };
  }

  const args = ['exec', '--json', '--skip-git-repo-check', '-m', config.model, '--cd', cwd, prompt];
  onEvent('codex', 'info', `spawn: codex ${args.slice(0, -1).join(' ')} <prompt:${prompt.length}ch> · HOME=${account.codexHome ?? '(default)'}`);

  return await new Promise(resolve => {
    const child = spawn('codex', args, {
      env: accountEnv(account),
      cwd,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let finalText = '';
    let stderrTail = '';
    let buf = '';
    let settled = false;
    const finish = (out) => { if (!settled) { settled = true; clearInterval(heartbeat); clearTimeout(timer); resolve(out); } };

    const handleLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let evt = null;
      try { evt = JSON.parse(trimmed); } catch { /* non-JSON line */ }
      if (!evt) { onEvent('codex', 'info', trimmed.slice(0, 400)); return; }
      const item = evt.item ?? evt?.msg ?? evt;
      const type = item?.type ?? evt.type ?? 'event';
      if (item?.type === 'agent_message' && item.text) {
        finalText += (finalText ? '\n\n' : '') + item.text;
        onEvent('codex', 'info', String(item.text).slice(0, 400));
      } else if (type === 'error' || evt.type === 'error') {
        onEvent('codex', 'error', String(item?.message ?? evt?.message ?? trimmed).slice(0, 400));
      } else if (type === 'turn.completed' || type === 'turn.failed') {
        onEvent('codex', type === 'turn.completed' ? 'ok' : 'error', JSON.stringify(item?.usage ?? {}).slice(0, 200) || type);
      } else {
        onEvent('codex', 'tool', trimmed.slice(0, 400));
      }
    };

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        handleLine(buf.slice(0, idx));
        buf = buf.slice(idx + 1);
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => { stderrTail = (stderrTail + chunk).slice(-2000); });

    const heartbeat = setInterval(() => onEvent('codex', 'info', '… working (heartbeat)'), 30_000);
    const timer = setTimeout(() => {
      onEvent('codex', 'error', `phase exceeded timeout of ${Math.round(config.phaseTimeoutMs / 1000)}s — killing codex`);
      child.kill('SIGKILL');
      finish({ text: finalText, ok: false, error: 'timeout' });
    }, config.phaseTimeoutMs);

    child.on('error', err => {
      onEvent('codex', 'error', `spawn failed — ${err.message}`);
      finish({ text: '', ok: false, error: err.message });
    });
    child.on('close', code => {
      if (buf.trim()) handleLine(buf);
      const ok = code === 0;
      onEvent('codex', ok ? 'ok' : 'error', `codex exited with code ${code}${ok ? '' : ` — stderr: ${stderrTail.slice(-400)}`}`);
      finish({ text: finalText || stderrTail.slice(-4000), ok, error: ok ? undefined : `codex exited ${code}` });
    });
  });
}

const tick = (ms) => new Promise(r => setTimeout(r, ms));
