# Voice setup

The app binds to IPv4 loopback. Keep it on a trusted personal computer. Use [the local app URL](http://interview.localhost:4381/) for both browser audio and agent access. Opening the app does not start an agent session.

## Local speech

On macOS the server reads questions with the installed Yuna or Samantha system voice. Temporary question audio is removed after synthesis. A browser voice marked local is the fallback. Without a voice, the question stays visible.

To recognize answers locally, install [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and an [OpenAI Whisper](https://github.com/openai/whisper) multilingual model in GGML format. Both projects use the MIT license. This repository contains neither binaries nor model weights. The tested setup used whisper.cpp v1.9.6 with the multilingual small model. The command must accept WAV on standard input and support `-otxt -of -`.

For a local build on a Mac with CMake and Xcode command line tools, start outside this repository. Skip the model download if you already have a compatible model.

```sh
git clone --depth 1 --branch v1.9.6 https://github.com/ggml-org/whisper.cpp.git
cd whisper.cpp
cmake -S . -B build -DBUILD_SHARED_LIBS=OFF -DGGML_METAL_EMBED_LIBRARY=ON -DCMAKE_BUILD_TYPE=Release
cmake --build build --target whisper-cli --config Release
sh models/download-ggml-model.sh small
install -d -m 700 "$HOME/.interview-room" "$HOME/.interview-room/bin"
install -m 700 build/bin/whisper-cli "$HOME/.interview-room/bin/whisper-cli"
ln -s "$PWD/models/ggml-small.bin" "$HOME/.interview-room/model.bin"
```

The app captures mono PCM, converts it to 16 kHz WAV in memory, posts it to loopback and pipes it to the local executable. Recording starts only on a user gesture. If permission is denied you can type. If transcription fails, retry, enter text or keep timing only.

## ElevenAgents

The tested agent used [Custom voice mode](https://elevenlabs.io/docs/eleven-agents/customization/realtime-models). This mode lets the same agent handle both real-time voice and short text-only sessions.

1. Create a blank agent. Set Korean as default. Paste [the system prompt](../agent/prompt.txt). Set the entire first message to `{{opening_question}}`. The browser supplies the first question at connection time.
2. Use the stock Eric voice with Eleven v4 Turbo. Select Scribe v3 Live for ASR when exposed by the workspace. The tested LLM was Gemini 3.1 Flash Lite with minimal reasoning, temperature 0, a 180-token response limit, parallel tool calls off and backup models disabled.
3. In **Tools > Add tool > New tool > Client tool**, use **Edit as JSON**. The dashboard accepts a flat parameter list. Run `node scripts/dashboard-tool.mjs` and paste its output. The [API schema](../agent/record_answer.json) uses an object instead. Confirm **Wait for response**, a required string named `tip`, a six-second timeout and no pre-tool speech. Attach only `record_answer`.
4. In **Agent settings > Advanced**, select Patient, disable speculative turns and file attachments, set turn timeout to 20 seconds, silence hangup to 35 seconds and conversation duration to 360 seconds. Alongside audio, interruption, user transcript, agent response and response correction, enable `client_tool_call` and `vad_score`.
5. In **Privacy**, disable **Store Call Audio** and enable **Zero Retention Mode**. Confirm the published settings by reopening the agent. Availability and LLM compatibility depend on the workspace. Check [retention options](https://elevenlabs.io/docs/eleven-api/resources/zero-retention-mode) before discussing private information.
6. In **Security**, set the [origin allowlist](https://elevenlabs.io/docs/eleven-agents/customization/authentication) to `interview.localhost` without a port. Reject a missing Origin header. Allow only language and text-only overrides. Leave agent authentication off for this origin-based configuration. Disable bursting and queuing. The test agent allowed one concurrent call and 12 calls a day.
7. Publish, reopen the agent and confirm the prompt, tool, voice, hosts and privacy settings. Use your own agent ID in `~/.interview-room/config.json`. Protect it with owner-only permissions.

```json
{
  "enabled": true,
  "auth": "origin",
  "agentId": "<paste your own agent ID here>",
  "liveSeconds": 30,
  "cloudCalls": 1
}
```

Reload the app. The agent ID is passed to the browser only when connecting. A domain allowlist checks the origin and cannot establish a person's identity. Keep this design on a single-user machine. For a network service add user authentication and a server issuing short-lived signed URLs, then use private-agent authentication in place of this allowlist.

### Cost controls

**Local practice** uses no ElevenLabs credits. **AI follow-up** uses one text session per submitted primary answer, up to `cloudCalls` per rehearsal. **Live interview** uses a voice connection for up to `liveSeconds` per rehearsal. It falls back to local practice on disconnection. These controls limit time and session count. Actual charges depend on [ElevenAgents pricing](https://elevenlabs.io/pricing/agents) and model use.

The optional balance button appears when the official ElevenLabs CLI is installed under `~/.interview-room/cli/node_modules/.bin/elevenlabs` and an agent is configured. The tested CLI version was 1.21.0. It runs `user subscription get` only on demand and returns a remaining count to the page. It needs user-read permission. Use a separate authenticated CLI session with appropriate permissions. The app does not provision credentials or change billing.

### Troubleshooting

- If the service rejects the domain, check the page URL, the exact allowed hostname and that the configuration is published. Keep the browser on port 4381.
- If an agent response does not arrive, the local question deck remains available. Select **History** for completed notes.
- If a custom deck is malformed, compare both language blocks and the question kind with the [sample](../examples/questions.example.json). The server rejects extra fields such as answer scripts.
