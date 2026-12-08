# Let-s-do-it-again

## Luna Command — multi-account Antigravity-style agent teams on Codex Luna 6

**`luna-command/`** holds the full app: an Antigravity-style, agent-first command center for Android.
Teams of AI agents (Planner · Builder · Reviewer · Verifier) run across **different accounts** — every agent on every team is locked to **Codex Luna 6** (`luna-6`).

### 📱 Get the APK
Latest build: **Releases → `luna-command-v1.0.0`** → [`app-debug.apk`](../../releases/download/luna-command-v1.0.0/app-debug.apk) (debug-signed, sideloadable)

Every push to the development branch rebuilds it via `.github/workflows/build-apk.yml` (web build → Capacitor Android platform → `assembleDebug` → artifact + release asset).

### What's inside
- **Mission Control** — fleet KPIs, recent missions, account mesh, team fleet
- **Mission Console** — dispatch a mission with natural language; watch the agent terminal live; Artifacts (task list → implementation plan → walkthrough → verification) with approve / request-changes revision loop
- **Artifact review policies** per project: `Always Proceed` · `Review Plans` · `Review All`
- **Account Mesh** — one login per seat (Personal, Studio Sandbox, Org Work…), per-team bindings, API keys stored on-device, live "Test Luna 6" connectivity probe; Codex OAuth stubbed behind the `AccountAuthProvider` interface for later
- **Live mode** calls an OpenAI-compatible endpoint with the bound account's key (`Authorization: Bearer …`, `model: "luna-6"`); without a key, runs fall back to clearly-labelled on-device simulation
- **Multi-folder projects** with per-project team rosters

### Develop
```bash
cd luna-command
npm install
npm run dev        # local dev server
npm run build      # typecheck + production bundle
npx cap add android && npx cap sync android   # native shell (CI does this)
```

To go live: open the APK → **Accounts** → add an account with your Codex/OpenAI key → bind teams → launch a mission. Accounts without keys run simulated, always labelled as such.

### Notes
- Model is intentionally locked: `LUNA_MODEL_ID` in `luna-command/src/types.ts`
- Simulated output is always badged `SIMULATED` — never passed off as live Luna 6
- OAuth multi-account sign-in: `provider: 'oauth'` stub in Accounts; drop a real device-login flow behind `AccountAuthProvider` when ready

---
Existing files: `3d-animator.zip` — original repo content, untouched.
