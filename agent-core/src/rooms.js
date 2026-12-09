// agent-core · rooms — WhatsApp-style team rooms where every agent is backed by its own account
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from './config.js';

const now = () => Date.now();
const PALETTE = ['#8b5cf6', '#22d3ee', '#34d399', '#f5c86e', '#fb7185', '#38bdf8', '#a3e635', '#e879f9'];

/**
 * Separate from the legacy mission store — rooms are the primary product now.
 * Agents 1..N, each bound to one account (unlimited agents: seats are the limit, never the code).
 */
export class RoomStore {
  constructor(dataDir) {
    this.dir = dataDir;
    this.agentsFile = path.join(dataDir, 'agents.json');
    this.roomsFile = path.join(dataDir, 'rooms.json');
    this.messagesFile = path.join(dataDir, 'messages.json');
    this.agents = new Map();
    this.rooms = new Map();
    this.messages = new Map(); // roomId -> Message[]
    this.tasks = new Map();    // roomId -> current task
    this._chain = Promise.resolve();
  }

  async load() {
    await fs.mkdir(this.dir, { recursive: true });
    const read = async (file, fallback = []) => {
      try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
    };
    for (const a of await read(this.agentsFile)) this.agents.set(a.id, a);
    for (const r of await read(this.roomsFile)) this.rooms.set(r.id, r);
    const msgs = await read(this.messagesFile);
    for (const msg of msgs) {
      if (!this.messages.has(msg.roomId)) this.messages.set(msg.roomId, []);
      this.messages.get(msg.roomId).push(msg);
    }
    // seed demo roster on first boot: one agent per configured account
    if (this.agents.size === 0 && config.accounts.length > 0) {
      const seeds = [
        { name: 'Atlas', roleHint: 'Planner', accountId: config.accounts[0]?.id },
        { name: 'Blaze', roleHint: 'Builder', accountId: config.accounts[1]?.id ?? config.accounts[0]?.id },
        { name: 'Sentinel', roleHint: 'Reviewer', accountId: config.accounts[2]?.id ?? config.accounts[0]?.id },
        { name: 'Vera', roleHint: 'Verifier', accountId: config.accounts[0]?.id }
      ].filter(s => s.accountId);
      for (const [i, s] of seeds.entries()) this.createAgent(s);
      const room = this.createRoom({
        name: 'Core Team', emoji: '🚀', color: PALETTE[0],
        memberIds: [...this.agents.keys()], policy: 'plans_only'
      });
      this.addMessage(room.id, { authorKind: 'system', kind: 'status', text: 'Room created. Add agents or seats, then give the team a task — they will plan, build, review and verify together.' });
      await this.persist();
    }
    return this;
  }

  _persist() {
    const a = JSON.stringify([...this.agents.values()], null, 2);
    const r = JSON.stringify([...this.rooms.values()], null, 2);
    const m = JSON.stringify([...this.messages.values()].flat(), null, 2);
    this._chain = this._chain.then(async () => {
      const write = async (file, content) => { const tmp = `${file}.tmp`; await fs.writeFile(tmp, content); await fs.rename(tmp, file); };
      await write(this.agentsFile, a);
      await write(this.roomsFile, r);
      await write(this.messagesFile, m);
    }).catch(err => console.error('[agent-core] room persist failed:', err.message));
    return this._chain;
  }

  persist = this._persist.bind(this);
  // tests / shutdown hooks await this to drain in-flight snapshots before wiping the data dir
  whenIdle() { return this._chain; }

  // ── agents (one per account; unlimited agents) ─────────────────────────────
  createAgent({ name, roleHint = 'Specialist', accountId, persona = '', color = null }) {
    const account = config.accounts.find(a => a.id === accountId);
    const id = randomUUID();
    const agent = {
      id,
      name: String(name).trim().slice(0, 40) || 'Agent',
      roleHint,
      accountId,
      accountLabel: account?.label ?? 'unknown seat',
      persona: persona || defaultPersona(roleHint),
      color: color ?? PALETTE[this.agents.size % PALETTE.length],
      createdAt: now()
    };
    this.agents.set(id, agent);
    this._persist();
    return agent;
  }

  listAgents() { return [...this.agents.values()].sort((a, b) => a.createdAt - b.createdAt); }
  getAgent(id) { return this.agents.get(id) ?? null; }

  removeAgent(id) {
    this.agents.delete(id);
    for (const room of this.rooms.values()) room.memberAgentIds = room.memberAgentIds.filter(x => x !== id);
    this._persist();
    return true;
  }

  // ── rooms ──────────────────────────────────────────────────────────────────
  createRoom({ name, emoji = '🧭', color = PALETTE[Math.floor(Math.random() * PALETTE.length)], memberIds = [], policy = 'plans_only' }) {
    const id = randomUUID();
    const room = {
      id,
      name: String(name).trim().slice(0, 60) || 'New team',
      emoji, color,
      memberAgentIds: [...new Set(memberIds)].filter(aid => this.agents.has(aid)),
      policy: ['always_proceed', 'plans_only', 'review_all'].includes(policy) ? policy : 'plans_only',
      createdAt: now(),
      lastMessageAt: now(),
      busy: false
    };
    this.rooms.set(id, room);
    this.messages.set(id, []);
    this._persist();
    return room;
  }

  listRooms() {
    return [...this.rooms.values()]
      .sort((a, b) => (b.lastMessageAt ?? 0) - (a.lastMessageAt ?? 0))
      .map(r => {
        const msgs = this.messages.get(r.id) ?? [];
        const last = msgs[msgs.length - 1];
        const t = this.tasks.get(r.id);
        const gatePending = !!t && (t.status === 'awaiting_plan_review' || t.status === 'awaiting_artifact_review');
        return {
          ...r,
          memberCount: r.memberAgentIds.length,
          gatePending,
          members: r.memberAgentIds.map(aid => this.agents.get(aid)).filter(Boolean).map(a => ({ id: a.id, name: a.name, color: a.color, roleHint: a.roleHint })),
          lastMessage: last ? { author: last.authorName ?? last.authorKind, text: last.text.slice(0, 120), at: last.createdAt, kind: last.kind } : null,
          messageCount: msgs.length
        };
      });
  }

  getRoom(id) { return this.rooms.get(id) ?? null; }

  roomFull(id) {
    const room = this.rooms.get(id);
    if (!room) return null;
    return {
      room: this.listRooms().find(r => r.id === id),
      messages: (this.messages.get(id) ?? []).slice(-150),
      task: this.tasks.get(id) ?? null
    };
  }

  deleteRoom(id) {
    this.rooms.delete(id);
    this.messages.delete(id);
    this.tasks.delete(id);
    this._persist();
    return true;
  }

  setMembers(id, memberIds) {
    const room = this.rooms.get(id);
    if (!room) return null;
    room.memberAgentIds = [...new Set(memberIds)].filter(aid => this.agents.has(aid));
    room.lastMessageAt = now();
    this._persist();
    return room;
  }

  setPolicy(id, policy) {
    const room = this.rooms.get(id);
    if (room) { room.policy = policy; this._persist(); }
    return room;
  }

  setBusy(id, busy) {
    const room = this.rooms.get(id);
    if (room) { room.busy = busy; this._persist(); }
  }

  // ── messages ───────────────────────────────────────────────────────────────
  addMessage(roomId, { authorKind, authorAgentId = null, role = null, kind = 'chat', text, artifact = null }) {
    const agent = authorAgentId ? this.agents.get(authorAgentId) : null;
    const msg = {
      id: randomUUID(),
      roomId,
      authorKind,                 // 'operator' | 'agent' | 'system'
      authorAgentId,
      authorName: agent?.name ?? (authorKind === 'operator' ? 'You' : 'Luna'),
      role: role ?? agent?.roleHint ?? null,
      color: agent?.color ?? (authorKind === 'operator' ? '#8b5cf6' : '#f5c86e'),
      kind,                       // chat | plan | build | review | verification | gate | status | artifact
      text: String(text ?? '').slice(0, 24_000),
      artifact,                   // {type,title,body,status,version,simulated,comments}
      createdAt: now()
    };
    if (!this.messages.has(roomId)) this.messages.set(roomId, []);
    const list = this.messages.get(roomId);
    list.push(msg);
    if (list.length > 500) list.splice(0, list.length - 500);
    const room = this.rooms.get(roomId);
    if (room) { room.lastMessageAt = msg.createdAt; }
    this._persist();
    return msg;
  }

  listMessages(roomId, limit = 150) { return (this.messages.get(roomId) ?? []).slice(-limit); }

  patchArtifactMessage(roomId, messageId, patch) {
    const list = this.messages.get(roomId) ?? [];
    const msg = list.find(m => m.id === messageId);
    if (!msg || !msg.artifact) return null;
    msg.artifact = { ...msg.artifact, ...patch };
    this._persist();
    return msg;
  }

  addArtifactComment(roomId, messageId, author, text) {
    const list = this.messages.get(roomId) ?? [];
    const msg = list.find(m => m.id === messageId);
    if (!msg?.artifact) return null;
    msg.artifact.comments = [...(msg.artifact.comments ?? []), { id: randomUUID(), author, text, at: now() }];
    this._persist();
    return msg;
  }

  // ── tasks (one active task per room) ──────────────────────────────────────
  setTask(roomId, task) { this.tasks.set(roomId, { ...task, updatedAt: now() }); this._persist(); }
  getTask(roomId) { return this.tasks.get(roomId) ?? null; }
}

function defaultPersona(roleHint) {
  switch (roleHint) {
    case 'Planner': return 'Staff engineer. Writes crisp task breakdowns and implementation plans before code is touched. Surfaces risks early.';
    case 'Builder': return 'Senior implementation agent. Ships production code and minimal, reviewable diffs. Narrates what changed.';
    case 'Reviewer': return 'Paranoid reviewer. Hunts regressions, bad abstractions, silent failures. Never waves work through.';
    case 'Verifier': return 'Skeptical verifier. Runs builds/tests/diff inspection and reports evidence with a PASS/FAIL verdict.';
    default: return 'Generalist specialist. Jumps in where the team needs depth.';
  }
}
