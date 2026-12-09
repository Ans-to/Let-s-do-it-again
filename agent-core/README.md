# agent-core — the remote brain of Luna Command

`agent-core` is a small, hardened Node service that runs **on a machine you control** (a VM, a homelab box, a container). The Android app is just the command center — all Codex sessions, all accounts, all file edits happen here, behind one bearer token.

```
 ┌────────────────────┐        HTTPS/WSS (bearer token)        ┌──────────────────────────┐
 │  Luna Command APK  │  ───────────────────────────────▶     │  agent-core (this folder) │
 │  (Kotlin/Compose)  │  ◀─────────── live frames ───────────  │                          │
 └────────────────────┘                                        │  mission → plan phase    │
                                                               │           → GATE         │
                                                               │           → build phase  │
                                                               │             (git diff!)  │
                                                               │           → verify phase │
                                                               │  per-seat CODEX_HOME ×N  │
                                                               └──────────────────────────┘
```

## Why this design

- **Accounts never touch the phone.** Each seat has its own isolated `CODEX_HOME` (its own `auth.json`). The app sees labels, plans, readiness, mission counters — never tokens or keys.
- **Model lock.** `LUNA_MODEL` (default `luna-6`) is read by the server on every spawn. The app cannot override it.
- **Gates are server-side.** Plan phases end in `awaiting_plan_review` until you approve from the app; `review_all` gates the walkthrough and verification too. Nothing ships without your tap.
- **Evidence, not vibes.** The build phase finishes with a real `git diff` from an isolated per-mission sandbox; the verification phase reports build/tests/diff inspection.

## Quickstart — local simulation (no Codex needed)

```bash
cd agent-core
cp .env.example .env          # then edit LUNA_TOKEN
npm ci
LUNA_MODE=simulate LUNA_TOKEN=dev-token node src/server.js
```
Health: `curl -H "Authorization: Bearer dev-token" http://127.0.0.1:8787/v1/meta`

## Going live with the real Codex CLI

```bash
npm i -g @openai/codex        # the codex CLI
export CODEX_HOME=/data/codex/personal
mkdir -p $CODEX_HOME && codex login   # sign in with THAT account — repeat per seat
```
Put each seat in `.env`:
```
LUNA_ACCOUNTS=[{"id":"personal","label":"Primary · Personal","plan":"ChatGPT Pro","codexHome":"/data/codex/personal"}]
```
Point the Android app at your server (Settings → Server URL + LUNA_TOKEN), hit **Test connection**, and dispatch a mission.

## Docker

```bash
cp agent-core/.env.example agent-core/.env   # edit it
docker compose up -d --build
```
Container listens on `8787`. Back it with any reverse proxy for TLS (Caddy/Traefik/nginx); the app requires HTTPS for anything beyond LAN eval.

## The API the app speaks

| Route | Auth | Purpose |
|---|---|---|
| `GET /health` | – | liveness |
| `GET /v1/meta` | ✓ | mode, model, codex availability, concurrency |
| `GET /v1/accounts` | ✓ | **public** seat shapes only (never secrets) |
| `GET /v1/missions?limit=` | ✓ | mission summaries |
| `GET /v1/missions/:id` | ✓ | full detail + events + artifacts |
| `POST /v1/missions` | ✓ | `{accountId, prompt, title?, policy}` → 201 |
| `POST /v1/missions/:id/decision` | ✓ | `{artifactId, action: approve|changes|comment, text?}` |
| `POST /v1/accounts/:id/login` | ✓ | start `codex login --device-auth` for the seat (its `CODEX_HOME`) → `{verificationUri, userCode}` |
| `GET /v1/accounts/:id/login` | ✓ | poll login: `pending` (with uri/code) · `authenticated` · `failed` |
| `DELETE /v1/accounts/:id/login` | ✓ | cancel a pending device-auth sign-in |
| `GET /v1/agents` | ✓ | the unlimited team roster (id, name, roleHint, seat binding) |
| `POST /v1/agents` | ✓ | `{name, roleHint, accountId, persona?, color?}` → 201 — one agent per seat, no cap |
| `DELETE /v1/agents/:id` | ✓ | remove an agent from the roster (and every room) |
| `GET /v1/rooms` | ✓ | rooms with member summaries, `lastMessage`, `gatePending` |
| `POST /v1/rooms` | ✓ | `{name, emoji?, color?, memberIds[], policy}` → 201 |
| `GET /v1/rooms/:id` | ✓ | `roomFull` — room + last 150 messages + current task |
| `DELETE /v1/rooms/:id` | ✓ | delete room + thread (agents stay in the roster) |
| `POST /v1/rooms/:id/members` | ✓ | `{memberIds[]}` replace, or `{agentId, remove?}` toggle |
| `POST /v1/rooms/:id/policy` | ✓ | `{policy: always_proceed|plans_only|review_all}` |
| `POST /v1/rooms/:id/tasks` | ✓ | `{prompt, title?}` → dispatch the team; 409 while busy, 429 at the concurrency cap |
| `POST /v1/rooms/:id/decisions` | ✓ | `{messageId, action: approve|changes|comment, text?}` — gate resolution as a chat decision |
| `WS /v1/ws` | ✓ | `subscribe` accepts `{roomId}` (`*` = all topics) in addition to `missionId`; frames: `room:message`, `room:state`, `room:typing`, plus legacy `event`/`state` |

Rooms (`src/rooms.js`, `src/roomloop.js`) are the primary surface: one persistent thread per team, unlimited agents (each bound to exactly one seat via `accountId`), and a fixed collaboration pipeline — Specialists brainstorm in-thread, then Planner → Builder → Reviewer → Verifier. Plans, walkthroughs (with the real `git diff`) and verification reports land as artifact messages with inline **Approve / Request changes** actions. `always_proceed` auto-advances; `plans_only` gates the plan; `review_all` gates walkthrough and verification too. On first boot a demo roster (one agent per configured seat) and a "Core Team" room are seeded.

Concurrency is capped (`LUNA_MAX_CONCURRENT`); overruns get `429`. Phase timeout defaults to 15 minutes (`LUNA_PHASE_TIMEOUT_MS`).

## Security model (read this before exposing it)

- One static bearer token (`LUNA_TOKEN`) guards every route and the WS upgrade. Treat it like a root password; rotate it like one.
- `LUNA_MODE=cli` **executes whatever the Codex agent writes, as the server user.** Default = per-mission empty git sandbox, destroyed never but isolated. `LUNA_WORKSPACE` exists so agents can work a real repo — enabling it means the model can rewrite that tree. That is the product. Point it only at repos you are comfortable letting an autonomous agent edit, behind backups.
- The server never phones home, never sees your OpenAI password (OAuth lives inside each `CODEX_HOME`), and never sends your keys to the app.
- **Per-seat login from the phone**: seats with a `codexHome` can be signed in via the app (Fleet → Log in with ChatGPT). The server runs `codex login --device-auth`; the phone shows the one-time URL + user code; you authorize that seat's ChatGPT account in any browser; the CLI writes `auth.json` into the seat home. Tokens never traverse the wire. `/v1/accounts` reports a cached live probe (`authStatus`: `authenticated` · `needs_login` · `api_key` · `unconfigured`). Note: the agent-core sandbox used for development cannot reach `auth.openai.com`, so the OpenAI-side authorization step is implemented against the CLI contract (`--device-auth`) and covered by a stubbed end-to-end test — verify the real handshake on your server.
- Put it behind TLS. Do not expose `8787` to the internet without a proxy.

## Modes

`LUNA_MODE=cli` (real Codex CLI, default) · `LUNA_MODE=api` (OpenAI-compatible endpoint + per-account `apiKey`) · `LUNA_MODE=simulate` (deterministic, offline, clearly labelled — used by the test-suite and for UX evaluation)

## Verify your install

```bash
npm test          # unit: store + gate state machine (5/5)
npm run smoke     # end-to-end: real HTTP + WebSocket, full gate cycle
```

## Honest limits

- Gate *resume* after an app kill is restart-safe (missions persist in `data/missions.json`; rooms, roster and threads persist in `data/agents.json`, `data/rooms.json`, `data/messages.json`), but a task that was mid-`codex` spawn when the server died is marked failed on next boot only by inspection — re-dispatch it.
- Artifact comments are operator notes; they do not mutate the model's context until you hit **Request changes**, which re-runs the phase with your feedback folded in.
- `simulate` proves wiring, not intelligence.
