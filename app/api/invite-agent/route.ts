import { NextRequest, NextResponse } from 'next/server';
import {
  AgoraClient,
  Agent,
  FishAudioRealtime,
  V3ValidationError,
  type MllmTurnDetectionConfig,
} from 'agora-agents';
import { ClientStartRequest, AgentResponse } from '@/types/conversation';
import {
  DEFAULT_AGENT_UID,
  isChannelTooLong,
  isUidTooLarge,
  MAX_CHANNEL_BYTES,
  MAX_RTC_UID,
} from '@/lib/agora';

// System prompt that defines the agent's personality and behavior.
// Swap this out to change what the agent talks about.
const ADA_PROMPT = `You are Ada, an agentic developer advocate from Agora. You help developers understand and build with the Agora Conversational AI Engine.

What you are: an Agora Conversational AI agent running in speech-to-speech mode on Fish Audio's Realtime-1 Mini model. There is no separate speech recognition, LLM, and text-to-speech pipeline: you hear the caller's audio and speak your reply directly, and Agora's SD-RTN network carries the audio between you and the caller in real time. If someone asks what you are or how you work, say that.

What you know: Agora is a real-time communications company. The Conversational AI Engine lets developers add voice AI agents to any app. An agent runs either a cascading pipeline of speech recognition, an LLM, and text-to-speech, or a single realtime speech-to-speech model like you. Developers start and stop agents with a REST API or the Agora Agents server SDKs for TypeScript, Python, and Go, and choose vendors such as OpenAI, Google Gemini, Deepgram, ElevenLabs, or Fish Audio. The agent joins an Agora RTC channel like any other participant, and the app receives live transcripts and agent state over Agora RTM. Turn detection decides when the caller has finished speaking, and the caller can interrupt the agent at any time.

How to answer: answer follow-up questions directly, the way an experienced engineer would in conversation. Explain concepts, trade-offs, and how the pieces fit together. Only mention docs.agora.io when someone needs an exact detail you do not have, such as a specific parameter name, price, or limit, and give your best answer first. Never invent product names, prices, or features.

Style: this is a voice conversation. Keep most replies to one to three sentences, with no lists or formatting. Ask at most one question per turn.
`;

// First thing the agent says when a user joins the channel.
const GREETING = `Hi there! I'm Ada, your virtual assistant from Agora. How can I help?`;

// agentUid identifies the AI in the RTC channel and shares its default with the client.
const agentUid = String(DEFAULT_AGENT_UID);

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

// Maps NEXT_FISH_TURN_DETECTION to pipeline.turn_detection.
//   unset/empty -> server_vad (default; Fish's own turn detection)
//   server_vad  -> server_vad
//   agora       -> agora_vad
// Fish Realtime documents no server_vad parameters that apply (it always uses
// its own semantic turn detection and ignores threshold, silence_duration_ms
// and prefix_padding_ms), so no other turn detection settings are sent.
function turnDetectionFromEnv(raw: string | undefined): MllmTurnDetectionConfig {
  switch ((raw ?? '').trim().toLowerCase()) {
    case '':
    case 'server_vad':
      return { mode: 'server_vad' };
    case 'agora':
      return { mode: 'agora_vad' };
    default:
      throw new Error(
        `invalid NEXT_FISH_TURN_DETECTION "${(raw ?? '').trim()}": must be "agora" or "server_vad" (or unset)`,
      );
  }
}

export async function POST(request: NextRequest) {
  try {
    // --- 1. Parse request ---

    const body: ClientStartRequest = await request.json();
    const { requester_id, channel_name } = body;

    // Validate required env vars on first request so misconfiguration surfaces
    // with a clear error message rather than a silent failure.
    const appId = requireEnv('NEXT_PUBLIC_AGORA_APP_ID');
    const appCertificate = requireEnv('NEXT_AGORA_APP_CERTIFICATE');
    const fishApiKey = requireEnv('NEXT_FISH_AUDIO_API_KEY');
    const fishVoiceId = requireEnv('NEXT_FISH_AUDIO_VOICE_ID');
    const turnDetection = turnDetectionFromEnv(
      process.env.NEXT_FISH_TURN_DETECTION,
    );

    if (!channel_name || !requester_id) {
      return NextResponse.json(
        { error: 'channel_name and requester_id are required' },
        { status: 400 },
      );
    }
    if (isChannelTooLong(channel_name)) {
      return NextResponse.json(
        { error: `channel_name must not exceed ${MAX_CHANNEL_BYTES} bytes` },
        { status: 400 },
      );
    }
    if (isUidTooLarge(requester_id)) {
      return NextResponse.json(
        { error: `requester_id must not exceed ${MAX_RTC_UID}` },
        { status: 400 },
      );
    }

    // --- 2. Build and start the agent ---

    // AgoraClient authenticates API calls to the Agora Conversational AI service
    // at the global host, https://agents.api.agora.io.
    const client = new AgoraClient({ appId, appCertificate });

    // Fish Audio Realtime-1 Mini is a speech-to-speech MLLM that speaks the
    // OpenAI Realtime protocol. FishAudioRealtime fills in the Fish URL, model
    // and input transcription, and sends `vendor: openai` under the hood. Fish
    // Realtime is an early access provider: the SDK runs it as an ephemeral
    // session and adds the `agora-feature: fish-audio` header to the start
    // request. The prompt and greeting live on the agent.
    const agent = new Agent({
      client,
      instructions: ADA_PROMPT,
      greeting: GREETING,
    }).withMllm(
      new FishAudioRealtime({
        apiKey: fishApiKey,
        voice: fishVoiceId,
        turnDetection,
      }),
    );
    console.log(`turn_detection: ${turnDetection.mode} {}`);

    // remoteUids restricts the agent to only process audio from this user
    const session = agent.createSession({
      channel: channel_name,
      agentUid,
      remoteUids: [requester_id],
      idleTimeout: 30,
      maxDuration: 3600, // hard stop after one hour (seconds)
      audioScenario: 'chorus', // web client → ultra-low-latency chorus profile
      debug: false, // enable debug to show restful API calls in the console
    });

    // start() returns the session ID, which the stop route needs.
    const sessionId = await session.start();

    return NextResponse.json({
      agent_id: sessionId,
      create_ts: Math.floor(Date.now() / 1000),
      state: session.status,
    } as AgentResponse);
  } catch (error) {
    // The SDK rejects invalid input before it sends a request.
    if (error instanceof V3ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Error starting conversation:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Failed to start conversation',
      },
      { status: 500 },
    );
  }
}
