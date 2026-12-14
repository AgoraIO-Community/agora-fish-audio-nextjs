> **When to Read This:** Load this document when you are changing the agent's prompt, greeting, voice, or Fish Realtime model options.

# Invite Agent Config

## Where It Lives

All of the managed agent configuration is built in `app/api/invite-agent/route.ts`. The route receives `{ requester_id, channel_name }` from `LandingPage`, constructs an `Agent` from `agora-agents`, and starts a session bound to the requester's RTC channel.

## Top-Level Constants

| Constant            | Default                                              | Purpose                                                   |
| ------------------- | ---------------------------------------------------- | --------------------------------------------------------- |
| `ADA_PROMPT`        | Long-form instructions for "Ada", an Agora assistant | The system prompt for the LLM.                            |
| `GREETING`          | Friendly first line                                   | Spoken on session start.                                 |

Agent behavior is configured in code: edit `GREETING` or `ADA_PROMPT` directly.

## The Agent Builder Chain

`AgoraClient` is constructed first — it carries the region and credentials for all API calls. `area` belongs here, not on the session.

```ts
const client = new AgoraClient({ area: Area.US, appId, appCertificate });

const agent = new Agent({
  client,
  advancedFeatures: { enable_rtm: true },
  parameters: {
    data_channel: 'rtm',
    enable_error_message: true,
    enable_metrics: true,
  },
}).withMllm(
  new FishAudioRealtime({
    apiKey: requireEnv('NEXT_FISH_AUDIO_API_KEY'),
    voice: requireEnv('NEXT_FISH_AUDIO_VOICE_ID'),
    greetingMessage: GREETING,
    messages: [{ role: 'system', content: ADA_PROMPT }],
    turnDetection, // from NEXT_FISH_TURN_DETECTION: server_vad (default) or agora_vad
  }),
);
```

The prompt and greeting are set on the MLLM, not the `Agent`. `FishAudioRealtime` sends `vendor: openai` underneath and defaults the Fish URL, `realtime-1-mini` model. Caller transcripts are on by default: the SDK sends an empty `input_audio_transcription` object (required for the user's spoken turns to appear), Fish uses its own transcription model, and transcripts arrive once per completed turn. The SDK routes this session through the preview endpoint (`agora-feature: fish-audio`) based on the Fish URL and model, so `/api/stop-conversation` stops it with `createPreviewRoute(client, [PreviewFeatures.FishAudio])`.

## Session Options

`createSession` takes the `AgoraClient` as its first argument, then the session options object. `session.start()` is called separately and returns the `agentId`.

```ts
const session = agent.createSession({
  channel: channel_name,
  agentUid,
  remoteUids: [requester_id],
  idleTimeout: 30,
  expiresIn: ExpiresIn.hours(1),
  debug: false,
});
const agentId = await session.start();
```

| Option        | Effect                                                                               |
| ------------- | ------------------------------------------------------------------------------------ |
| `channel`     | The RTC channel name the agent joins.                                                |
| `agentUid`    | The UID the agent occupies in the channel, shared through `lib/agora.ts`.             |
| `remoteUids`  | Restricts the agent to the requester's UID — protects against cross-channel sniping. |
| `idleTimeout` | Seconds of silence before the session ends.                                          |
| `expiresIn`   | Hard ceiling on session length, mirrors the 1-hour RTC token.                        |
| `debug`       | Logs Agora REST API calls to the console when `true`.                                |

## Editing Each Surface

### Change the prompt

Edit `ADA_PROMPT`. It is sent as the MLLM system message; very long prompts amplify latency.

### Change the greeting

Edit `GREETING` in `app/api/invite-agent/route.ts`.

### Change turn detection

Set `NEXT_FISH_TURN_DETECTION` to `server_vad` (default, Fish decides turns) or `agora` (sends `agora_vad`). Fish ignores `threshold`, `silence_duration_ms` and `prefix_padding_ms`, so no `server_vad_config` is sent. Any other value makes the route return `500`.

### Change the voice

Set `NEXT_FISH_AUDIO_VOICE_ID` to another Fish Audio voice (reference model) ID.

## Response Contract

On success the route returns `AgentResponse`:

```json
{
  "agent_id": "string",
  "create_ts": 1700000000,
  "state": "RUNNING"
}
```

`agent_id` is what `LandingPage` later passes to `/api/stop-conversation`.

## Verification

`scripts/verify-api-contracts.ts` mocks `Agent.prototype.createSession` (and `fetch` for the stop route) and asserts:

- Missing `channel_name` or `requester_id` → `400`.
- Mocked success → `200` with `agent_id`, `create_ts`, `state`.

After editing this file, run:

```bash
pnpm run verify:api
pnpm run typecheck
```

## Failure Modes

| Symptom                                                | Cause                                                          |
| ------------------------------------------------------ | -------------------------------------------------------------- |
| `400 channel_name and requester_id are required`       | Browser sent an empty body or wrong field names.               |
| `500 Agora credentials are not set`                    | `NEXT_AGORA_APP_CERTIFICATE` missing in env.                   |
| Agent joins but never speaks                           | Wrong `NEXT_FISH_AUDIO_VOICE_ID` or invalid Fish API key.      |
| Agent state stuck on `IDLE`                            | `enable_rtm: true` missing or RTM client not subscribed yet.   |
| `verify:api` fails on the route                        | New required field added without updating the harness.         |

## See Also

- [Back to Workflows](../05_workflows.md)
- [Back to Interfaces](../06_interfaces.md)
- [Token Model](token_model.md)
