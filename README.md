# agora-fish-audio-nextjs

A Next.js voice agent on Fish Audio Realtime-1 Mini, a speech-to-speech model, running on Agora Conversational AI Engine. You talk, the agent answers in the Fish voice you choose, and the page shows a live transcript, agent state and per-stage latency. Built with the [`agora-agents`](https://www.npmjs.com/package/agora-agents) TypeScript SDK and its `FishAudioRealtime` vendor.

Built on `agora-agents` v3. Fish Realtime is an Early Access (EAP) provider: each start is an ephemeral session, and the SDK adds the `agora-feature: fish-audio` header for you, so you only supply credentials. Your Agora project must be entitled to the feature. The SDK v2 version of this recipe lives on the `v2` branch.

## Requirements

- Node.js 22+ and pnpm 10+.
- The [Agora CLI](https://github.com/AgoraIO-Community/cli) (optional, but the fastest path).
- An Agora project with an App ID, an App Certificate and Conversational AI enabled ([Agora Console](https://console.agora.io)).
- A Fish Audio API key and a Fish voice ID.

## Quick start

```bash
agora init my-fish-agent --recipe agora-fish-audio-nextjs
cd my-fish-agent
```

`agora init` clones this repo, binds an Agora project and writes `.env.local` with `NEXT_PUBLIC_AGORA_APP_ID` and `NEXT_AGORA_APP_CERTIFICATE`. Add the Fish values to `.env.local`:

```bash
NEXT_FISH_AUDIO_API_KEY=<your Fish Audio API key>
NEXT_FISH_AUDIO_VOICE_ID=2321552f1b0d4120b89e59a108bfa9d7
```

Then:

```bash
pnpm install
pnpm run dev
```

Open the URL that `pnpm run dev` prints, allow microphone access, and start the conversation.

### Manual setup

```bash
git clone https://github.com/AgoraIO-Community/agora-fish-audio-nextjs
cd agora-fish-audio-nextjs
cp env.local.example .env.local
agora project use <your-project>     # or pass --project <name-or-id> below
agora project env write .env.local   # or: agora quickstart env write .
pnpm install
```

Copy the example first: `agora project env write` updates the two Agora keys in place and keeps the Fish lines. On a clone without an existing `.env.local` it writes only the Agora keys. Then fill in the Fish values (`NEXT_FISH_AUDIO_API_KEY`, `NEXT_FISH_AUDIO_VOICE_ID`) in `.env.local`.

Run `pnpm run dev`. If the agent does not join or transcripts are missing, run `agora project doctor --deep`.

## Environment variables

Defined in [`env.local.example`](./env.local.example).

| Variable | Required | Scope | Description |
| --- | :---: | --- | --- |
| `NEXT_PUBLIC_AGORA_APP_ID` | yes | client + server | Agora App ID. |
| `NEXT_AGORA_APP_CERTIFICATE` | yes | server only | Agora App Certificate. |
| `NEXT_FISH_AUDIO_API_KEY` | yes | server only | Fish Audio API key. |
| `NEXT_FISH_AUDIO_VOICE_ID` | yes | server only | A 32-hex Fish Voice Library ID from the [fish.audio](https://fish.audio) voice library, for example Reese `2321552f1b0d4120b89e59a108bfa9d7`. |
| `NEXT_FISH_TURN_DETECTION` | no | server only | `server_vad` (default, Fish decides turns) or `agora` (Agora VAD). Any other value makes `/api/invite-agent` return an error. Restart the dev server after changing it. |

## How it works

- The browser requests an RTC + RTM token from `/api/generate-agora-token`, logs in to RTM and joins the channel.
- `POST /api/invite-agent` starts an ephemeral session (`POST /v1/projects/{appid}/sessions/ephemeral`) with `FishAudioRealtime` and returns the session ID as `agent_id`. The system prompt and greeting live on the `Agent` (`instructions`, `greeting`).
- Audio flows over RTC. Transcripts, agent state, metrics and errors arrive over RTM.
- `POST /api/stop-conversation` stops the session by ID with `client.sessions.stop` (`POST /v1/projects/{appid}/sessions/{id}:stop`). No feature header is needed to stop.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./system-architecture-dark.svg">
  <img src="./system-architecture.svg" alt="System architecture">
</picture>

## Customize

- Prompt and greeting: `ADA_PROMPT` and `GREETING` in [`app/api/invite-agent/route.ts`](./app/api/invite-agent/route.ts).
- Voice: `NEXT_FISH_AUDIO_VOICE_ID`.
- Turn detection: `NEXT_FISH_TURN_DETECTION`. Fish ignores `threshold`, `silence_duration_ms` and `prefix_padding_ms`.
Keep the Fish URL and model unchanged. The SDK uses them to detect Fish Realtime and add the `agora-feature: fish-audio` header.

## Muting and turn detection

Muting sends about 1.5 s of silence before it releases the microphone. Fish's server-side turn detection (`server_vad`, the default) decides that you are done speaking from the pause it hears, and stopping the track instantly leaves the turn open, so the agent never answers if you mute mid-sentence. The delay is `MUTE_RELEASE_DELAY_MS` in [`components/ConversationComponent.tsx`](./components/ConversationComponent.tsx). Agora VAD (`NEXT_FISH_TURN_DETECTION=agora`) does not depend on this.

## Verify

```bash
pnpm run lint
pnpm run typecheck
pnpm run verify:api
pnpm run build
```

`pnpm run verify` runs `pnpm run doctor` and then these. `doctor` needs the four required values in `.env.local`. `verify:api` mocks `fetch` and makes no network calls to Agora or Fish. It checks the exact v3 start request (ephemeral URL, `agora-feature` header, pipeline, turn detection, lifecycle, no v2 fields), RTC limits, token services and stop by session ID.

## Troubleshooting

- Agent does not join, or transcripts are missing: run `agora project doctor --deep`.
- RTM login fails: keep `generateClientToken` from `agora-agents` in the token route. It signs RTC and RTM; an RTC-only token cannot log in to RTM.
- Start returns 400 or 403 from Agora: check that your Agora project is entitled to the Fish Audio Early Access feature. A 400 can also be an invalid request rejected by the SDK, or a channel name over 64 bytes or a `requester_id` over 2147483647.
- Agent joins but never speaks: check `NEXT_FISH_AUDIO_API_KEY` and that `NEXT_FISH_AUDIO_VOICE_ID` is a Fish voice ID.
- Transcript speakers inverted: check the `uid === "0"` remap in [`components/ConversationComponent.tsx`](./components/ConversationComponent.tsx).

## Deploy

Set the four required environment variables (and optionally `NEXT_FISH_TURN_DETECTION`) in your host, for example Vercel, or build the included `Dockerfile`.

## More docs

- [AGENTS.md](./AGENTS.md)
- [docs/ai/RECIPE.md](./docs/ai/RECIPE.md)
- [docs/ai/L0_repo_card.md](./docs/ai/L0_repo_card.md)
- [CONTRIBUTING.md](./CONTRIBUTING.md)

Licensed under [MIT](./LICENSE).
