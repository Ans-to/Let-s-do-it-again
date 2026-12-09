# Let-s-do-it-again

## Luna Command — native Android command center for multi-account Codex Luna 6 agent teams

Antigravity-style, agent-first orchestration — rebuilt as a **real native Android app** with a **remote worker you own**. You talk to **teams of Luna 6 agents** in WhatsApp-style group rooms — each agent on **its own Codex account**, unlimited roster — and they complete the task together: Planner · Builder · Reviewer · Verifier (plus your own Specialists). The phone holds the gates; your server holds the credentials.

### 📱 Get the APK
Latest native build: **Releases → `luna-command-native-v1.2.1`** → [`app-debug.apk`](../../releases/download/luna-command-native-v1.2.1/app-debug.apk) (debug-signed). v1.2.1 fixes the artifact-pending status chip color and ships the app↔server contract test + emulator smoke gate; v1.2.0 added **in-app seat login** (`codex login --device-auth` per agent, from the phone); v1.1.0 added **Teams** rooms.

Every push to the dev branch rebuilds via `.github/workflows/build-native-apk.yml` (JDK 21 → Android SDK 35 → `gradle assembleDebug` → artifact + release).

### How it works

```
Luna Command APK (Kotlin + Jetpack Compose)
        │  REST + WebSocket, one bearer token
        ▼
agent-core (Node, your infra) ──► codex exec --model luna-6   ← per seat, isolated CODEX_HOME
        │              plan → [gate] → build (real git diff) → [gate] → review → verify
        ▼
data/agents.json · rooms.json · messages.json · missions.json — persistent, restart-safe
```

- **Teams-first UI** — the app opens on the Teams tab: a WhatsApp-style room per team. Tap in, give the team a task, watch them collaborate in-thread (brainstorm → plan → build → review → verify).
- **Unlimited agents, unlimited rooms** — every agent is bound to exactly one Codex seat (own `CODEX_HOME`, own `auth.json`) or one API key; add as many as you have accounts. The phone only sees public shapes; secrets never leave the server.
- **Model lock** — `luna-6` enforced server-side (`LUNA_MODEL`); the client cannot override it.
- **Gates server-side** — `always_proceed` / `plans_only` / `review_all` per room; approval resumes orchestration; request-changes re-runs the phase with your feedback — all decided as chat messages with Approve / Changes buttons.
- **Evidence** — build phase finishes with a real `git diff --stat` + full diff attached to the walkthrough artifact.

### Layout
- `luna-native/` — the native app (source of truth for the APK): Teams (rooms + group chat threads + composer) · Fleet (unlimited roster + seats) · Console (mission view) · Settings
- `agent-core/` — remote worker: HTTP API, WS live frames, Codex CLI orchestration, gates, per-seat accounts. `npm test` (5/5) and `npm run smoke` (live HTTP+WS cycle) both pass. See `agent-core/README.md` for deployment & security model.
- `luna-command/` — earlier Capacitor/web prototype (superseded by `luna-native/`; kept for reference)
- `.github/workflows/` — `build-native-apk.yml` (native) · `build-apk.yml` (prototype)
- `docker-compose.yml` — one-command agent-core deployment

### Quick start
```bash
# server (simulation mode, no Codex needed)
cd agent-core && npm ci
LUNA_MODE=simulate LUNA_TOKEN=dev-token node src/server.js

# phone: install app-debug.apk → Settings → http://<lan-ip>:8787 + dev-token → Test connection → Teams tab → open Core Team → give them a task
```

Go live: see `agent-core/.env.example` — three `codex login` invocations, one JSON array, done.

---
Existing files: `3d-animator.zip` — original repo content, untouched.
