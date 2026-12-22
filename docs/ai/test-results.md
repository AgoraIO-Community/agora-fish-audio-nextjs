# Test results

Verification record, 2026-12-14.

- Recipe: `agora-fish-audio-nextjs`
- SDK: Next.js `agora-agents 2.17.0` (npm)
- Agora CLI: 0.2.10

## Automated checks

| Command | Result |
| --- | --- |
| `pnpm run lint` | pass |
| `pnpm run typecheck` | pass |
| `pnpm run verify:api` | pass |
| `pnpm run build` | pass |

## Agora CLI setup

- `agora init <dir> --recipe agora-fish-audio-nextjs` was verified against a local stand-in for the recipes catalog API (`AGORA_RECIPES_BASE_URL`). It cloned the repo, wrote `.env.local` with the Agora App ID and certificate, and kept the Fish placeholders.
- `cp env.local.example .env.local` followed by `agora project env write .env.local` was verified on a fresh clone: it updates the Agora keys in place and keeps the Fish lines.
- `agora project env write .env.local` on a clone without an existing env file writes only the two Agora keys, so copy the example first.
- `agora quickstart env write .` was rerun in a fresh clone of this repo after the `env.local.example` rename: it detected the Next.js quickstart type, seeded `.env.local` from `env.local.example`, and wrote the Agora App ID (the App ID line is present) while keeping the Fish lines.

## Live session

Manual browser test on 2026-12-14 against the published SDK, with a real microphone and Fish Audio Realtime-1 Mini (`server_vad`).

- Agent start, greeting, two-way conversation, caller and agent transcripts, latency metrics, mute during an utterance (silence, then release) and stop: passed.

## 2026-12-22: move to SDK v3

The entries above were recorded against `agora-agents` 2.17.0; that version is kept on the `v2` branch. This branch uses `agora-agents` `^3.0.0` (lockfile 3.0.0): each start is an ephemeral session with the `agora-feature: fish-audio` header, stop is `client.sessions.stop` by session ID, and the token route uses `generateClientToken`. `pnpm run verify:api` now asserts the v3 start and stop requests.
