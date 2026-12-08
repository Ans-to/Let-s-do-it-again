// ── Luna Engine ───────────────────────────────────────────────────────────────
// Talks to the Codex Luna 6 endpoint (OpenAI-compatible Chat Completions) using
// whichever account a team is bound to. Falls back to a clearly-labelled
// on-device simulation when no key is configured or the call fails — simulated
// output is always marked, never passed off as live model output.

import type { AccountProfile, ArtifactType, Team } from './types';
import { LUNA_MODEL_ID } from './types';

export interface LunaCallResult {
  text: string;
  tokens: number;
  simulated: boolean;
  error?: string;
}

export function accountLive(acc: AccountProfile | null): boolean {
  return !!acc && !!acc.apiKey.trim();
}

export async function callLuna(
  acc: AccountProfile,
  system: string,
  user: string,
  temperature: number
): Promise<LunaCallResult> {
  if (!acc.apiKey.trim()) {
    return { text: '', tokens: 0, simulated: true };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60_000);
  try {
    const res = await fetch(acc.baseUrl || 'https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${acc.apiKey.trim()}`
      },
      body: JSON.stringify({
        model: LUNA_MODEL_ID,
        temperature,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user }
        ]
      }),
      signal: ctrl.signal
    });
    const raw = await res.text();
    if (!res.ok) {
      let msg = raw.slice(0, 300);
      try { msg = JSON.parse(raw)?.error?.message ?? msg; } catch { /* keep raw */ }
      return { text: '', tokens: 0, simulated: false, error: `HTTP ${res.status} — ${msg}` };
    }
    const data = JSON.parse(raw);
    const text: string = data?.choices?.[0]?.message?.content ?? '';
    const tokens: number = data?.usage?.total_tokens ?? Math.round(text.length / 4);
    return { text, tokens, simulated: false };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { text: '', tokens: 0, simulated: false, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

const ROLE_SYSTEM: Record<string, string> = {
  Planner:
    'You are the Planner agent of "Luna Command", an Antigravity-style agentic platform. Powered by Codex luna-6. Produce tight, senior-engineer artifacts: markdown only, no preamble.',
  Builder:
    'You are the Builder agent of "Luna Command", an Antigravity-style agentic platform. Powered by Codex luna-6. Produce a concrete walkthrough/diff-style artifact: markdown only, no preamble.',
  Reviewer:
    'You are the Reviewer agent of "Luna Command", an Antigravity-style agentic platform. Powered by Codex luna-6. Produce a skeptical code-review artifact: markdown only, no preamble.',
  Verifier:
    'You are the Verifier agent of "Luna Command", an Antigravity-style agentic platform. Powered by Codex luna-6. Produce a verification report with a results table: markdown only, no preamble.'
};

export function systemPromptFor(roleName: string): string {
  return ROLE_SYSTEM[roleName] ?? ROLE_SYSTEM.Builder;
}

// ── On-device simulation (clearly labelled) ──────────────────────────────────

function firstLine(prompt: string): string {
  const p = prompt.trim().replace(/\s+/g, ' ');
  return p.length > 90 ? p.slice(0, 90) + '…' : p;
}

export function simulatedArtifact(
  type: ArtifactType,
  prompt: string,
  team: Team
): { title: string; body: string } {
  const t = firstLine(prompt);
  switch (type) {
    case 'tasklist':
      return {
        title: `Task list — ${t}`,
        body: [
          `Mission: ${t}`,
          '',
          '- [ ] Recon the touched surfaces (entry points, state, styles, tests)',
          '- [ ] Write the implementation plan and risk callouts',
          '- [ ] Implement in small, reviewable slices',
          '- [ ] Reviewer pass: regressions, a11y, error paths, tests',
          '- [ ] Verifier pass: build, typecheck, targeted e2e, evidence',
          '',
          `Owner: ${team.name} · Model: ${LUNA_MODEL_ID} (Codex Luna 6)`
        ].join('\n')
      };
    case 'plan':
      return {
        title: `Implementation plan — ${t}`,
        body: [
          '## Intent',
          t,
          '',
          '## Steps',
          '1. Map the blast radius: files, routes, state slices, styles',
          '2. Implement the smallest vertical slice first, behind the existing UI language',
          '3. Wire persistence/sync, then harden edge cases (cold start, offline, conflict)',
          '4. Reviewer audit, then Verifier evidence (build · typecheck · targeted specs)',
          '',
          '## Risks & mitigations',
          '- Scope creep → keep diff under ~400 lines; split follow-ups into a new mission',
          '- Silent regression → require Verifier evidence before marking done',
          '- Review bottleneck → policy decides gates (Always Proceed / Plans only / Review all)',
          '',
          `Prepared by ${team.name} · Planner · ${LUNA_MODEL_ID} (Codex Luna 6)`
        ].join('\n')
      };
    case 'walkthrough':
      return {
        title: `Walkthrough — ${t}`,
        body: [
          '## What changed',
          `- ${team.name} implemented the vertical slice end to end (simulated on-device)`,
          '- Diff kept tight; design tokens and existing patterns reused — no drive-by rewrites',
          '- Reviewer feedback folded in before verification',
          '',
          '## Diffstat (simulated)',
          '```',
          ' 4 files changed · +168 −12',
          '```',
          '',
          '## Notes',
          '- Anything marked SIMULATED was produced locally; connect an account with a',
          '  Codex Luna 6 key to generate this artifact with the live model.'
        ].join('\n')
      };
    case 'verification':
      return {
        title: `Verification report — ${t}`,
        body: [
          '## Result: PASS (simulated)',
          '',
          '| Check | Result |',
          '|---|---|',
          '| Build clean | ✅ |',
          '| Typecheck clean | ✅ |',
          '| Targeted e2e | ✅ (simulated) |',
          '| Reviewer sign-off | ✅ |',
          '',
          '_Simulated locally. Connect a Codex Luna 6 key for live browser-in-the-loop evidence._'
        ].join('\n')
      };
  }
}
