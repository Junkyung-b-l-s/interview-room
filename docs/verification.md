# What was verified

## Connected smoke tests

A headless Chromium client used the installed ElevenLabs JavaScript SDK over WebSocket. The microphone fixture played generic sentences from standard macOS voices. The remote agent and its model responses were live. These checks did not involve the intended speaker's microphone.

| Evidence | Korean voice | English text follow-up |
| --- | --- | --- |
| Provider status | Done, 16 seconds | Done, 2 seconds |
| SDK connection | Conversation metadata received | Conversation metadata received |
| Agent response | Two responses, 18 audio chunks | Two text responses |
| Audio verification | 88,320 PCM samples at 16 kHz with a nonzero peak, followed by listening mode | No audio frames sent or received |
| Recognition | Two provider user transcripts | Local Whisper transcription reviewed before sending |
| Client tool | Two calls, two matching results | One call, one matching result |
| Sequence | Main, probe, end | Main text, approved answer text, generated probe, local continuation |
| Account usage | 233 credits | 35 credits |

These measurements apply to the test inputs. Provider metadata matched the total balance change. No audio was available in the provider history for either run. Message bodies returned redaction markers. Duration, status and cost remained available.

The real calls used an isolated example deck. The test harness kept notes out of the operator's history. Both resulting reports were separately written to a temporary local directory through the app API and retrieved through the history endpoint. The files included timing, coaching tips and tool counts and omitted full answer text.

## Failure cases and fixes

- **Host validation.** The agent dashboard accepted a hostname with a port. The WebSocket handshake still returned a domain denial before a session started. The same loopback hostname without a port in the allowlist worked. The server still checks the browser's exact host and origin.
- **Retention compatibility.** The first LLM configuration failed publication with Zero Retention Mode enabled. The agent was published with Gemini 3.1 Flash Lite and checked again through both the dashboard and the agent API.
- **Time versus connection cost.** A continuous cloud session would charge for time spent rehearsing a long answer. The app can transcribe locally and send one reviewed answer for a follow-up. During a simulated socket handoff the answer timer kept running. A real-time 122-second fixture triggered one alert, reached the follow-up and saved a review.

## Limits

The Korean conversation validated one complete question pair on a real session. Automated socket fixtures exercised the transition to another main question and rejection of duplicate tool calls. The English test exercised text-mode agent reasoning with local speech. Live English ASR, human recognition accuracy, pronunciation and speaker playback quality were not assessed.

No production keys, conversation IDs, raw recordings, account profiles or private question sets are included.
