// agent-core · mission store — durable JSON on disk, atomic writes, bounded event buffers
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const now = () => Date.now();

export class MissionStore {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'missions.json');
    this.dir = dataDir;
    this.missions = new Map();
    this._writeChain = Promise.resolve();
  }

  async load() {
    await fs.mkdir(this.dir, { recursive: true });
    try {
      const raw = await fs.readFile(this.file, 'utf8');
      const list = JSON.parse(raw);
      for (const m of list) this.missions.set(m.id, m);
    } catch (err) {
      if (err.code !== 'ENOENT') console.warn('[agent-core] store load failed, starting empty:', err.message);
    }
    return this;
  }

  _persist() {
    const snapshot = JSON.stringify([...this.missions.values()], null, 2);
    this._writeChain = this._writeChain.then(async () => {
      const tmp = this.file + '.tmp';
      await fs.writeFile(tmp, snapshot);
      await fs.rename(tmp, this.file);
    }).catch(err => console.error('[agent-core] persist failed:', err.message));
    return this._writeChain;
  }

  list() {
    return [...this.missions.values()]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(m => this.summary(m));
  }

  summary(m) {
    const { events, ...rest } = m;
    return { ...rest, eventCount: events.length };
  }

  get(id) { return this.missions.get(id) ?? null; }
  getFull(id) { return this.missions.get(id) ?? null; }

  create({ accountId, title, prompt, policy }) {
    const id = randomUUID();
    const mission = {
      id,
      title: title?.trim() || prompt.trim().slice(0, 80),
      prompt: prompt.trim(),
      accountId,
      policy: policy ?? 'plans_only',
      model: process.env.LUNA_MODEL ?? 'luna-6',
      status: 'planning',
      phase: 'plan',
      createdAt: now(),
      updatedAt: now(),
      progress: 4,
      tokensUsed: 0,
      events: [],
      artifacts: [],
      workspace: null,
      error: null
    };
    this.missions.set(id, mission);
    this.emit(id, { role: 'system', level: 'info', text: `Mission accepted · ${mission.model} · policy ${mission.policy}` }).catch(() => {});
    return mission;
  }

  async emit(id, { role, level, text }) {
    const m = this.missions.get(id);
    if (!m) return null;
    const ev = { id: randomUUID(), t: now(), role: role ?? null, level: level ?? 'info', text: String(text) };
    m.events.push(ev);
    if (m.events.length > 2000) m.events.splice(0, m.events.length - 2000);
    m.updatedAt = now();
    await this._persist();
    return ev;
  }

  async patch(id, patch) {
    const m = this.missions.get(id);
    if (!m) return null;
    Object.assign(m, patch, { updatedAt: now() });
    await this._persist();
    return m;
  }

  async addArtifact(id, artifact) {
    const m = this.missions.get(id);
    if (!m) return null;
    const a = {
      id: randomUUID(),
      type: artifact.type,
      title: artifact.title,
      body: artifact.body,
      version: artifact.version ?? 1,
      status: artifact.status ?? 'pending',
      author: artifact.author ?? 'Planner',
      simulated: !!artifact.simulated,
      createdAt: now(),
      comments: artifact.comments ?? []
    };
    m.artifacts.push(a);
    m.updatedAt = now();
    await this._persist();
    return a;
  }

  async patchArtifact(id, artifactId, patch) {
    const m = this.missions.get(id);
    if (!m) return null;
    const a = m.artifacts.find(x => x.id === artifactId);
    if (!a) return null;
    Object.assign(a, patch);
    m.updatedAt = now();
    await this._persist();
    return a;
  }

  async addArtifactComment(id, artifactId, author, text) {
    const m = this.missions.get(id);
    const a = m?.artifacts.find(x => x.id === artifactId);
    if (!a) return null;
    a.comments.push({ id: randomUUID(), author, text, at: now() });
    m.updatedAt = now();
    await this._persist();
    return a;
  }
}
