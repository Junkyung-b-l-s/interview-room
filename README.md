# Interview Room

An adult interview rehearsal app in Korean and English. Speak one answer, get one follow-up grounded in what you said, then move on. A two-minute cue helps you pace each answer. A short written review shows the structure, number cues and timing for each turn.

![A Korean interview question during an ElevenAgents voice session](docs/live.png)

## A real voice turn

In a live Korean test the agent asked “어떤 성과를 냈나요?” A synthetic microphone input said “제가 비용을 20% 줄였습니다.” The agent called `record_answer`, received `PROBE` and asked “어떤 과정을 통해 비용을 이십 퍼센트 절감하셨나요?” After a second answer it called the same tool and received `FINISH`.

The [test record](docs/verification.md) separates the live SDK session from automated tests. The [review screenshot](docs/review.png) shows the notes returned for those two inputs.

## Why the app owns the interview order

The model can pick an interesting detail to probe. The app knows which question is next, which answers have already been counted and how long the speaker took. A blocking [ElevenAgents client tool](https://elevenlabs.io/docs/eleven-agents/customization/tools/client-tools) connects those decisions.

1. The browser passes one opening question to the agent as a dynamic variable.
2. The agent listens and calls `record_answer` with a short coaching tip. The app pairs the tip with a pending answer and computes local cues.
3. The tool returns `PROBE`, `NEXT` plus a question, or `FINISH`. A call without a pending answer gets `WAIT`. Repeated tool calls cannot skip a turn.
4. The local server writes a plain-text review. It excludes raw recordings, full answers and conversation IDs. Follow-up questions and coaching tips can still reflect what you said.

| Mode | How a turn works | What goes to ElevenLabs |
| --- | --- | --- |
| Local practice | Local playback and recognition, or typed input. A prepared follow-up accompanies each question. | Nothing from the interview |
| AI follow-up | Review and edit a locally transcribed answer. Choose **Send to AI** for a tailored probe, or keep it local. The short text session ends after the probe. | The current question and approved answer text |
| Live interview | [ElevenLabs JavaScript SDK](https://elevenlabs.io/docs/eleven-agents/libraries/java-script) over WebSocket, audio in and out. A local buffer lets the speaker finish on-device when the live window ends. | Voice while connected, the current question, the next question when queued and tool results |

Live time and answer time are independent. The live window defaults to 30 seconds to control use. Answer timing starts at detected speech, warns at 120 seconds and submits at five minutes. Local time runs until the speaker finishes. Live time per answer is estimated from voice activity. A text-only answer has no measured duration.

## Run locally

Use Node.js 24 and pnpm 11. The included sample deck and keyboard input need no account.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm build
corepack pnpm start
```

Open [Interview Room](http://interview.localhost:4381/) in a recent Chromium browser. Use **EN** to switch to English. Choose a starting topic and a question count. The count covers main questions. Each one has a follow-up. The keyboard button starts a typed rehearsal. On macOS, after installing dependencies you can also double-click `Interview Room.command`.

For speech, allow the microphone after pressing **Start with mic**. In local mode press **Finish answer** or Space to close a turn. In live mode the agent listens for a natural pause. **End session** closes the cloud connection first and finishes any current voice answer locally. Reviews are available under **History**.

### Private files

The runtime directory defaults to `~/.interview-room`. Override it with `INTERVIEW_HOME` if needed. Keep it outside the checkout.

| Local path | Purpose |
| --- | --- |
| `questions.json` | Optional bilingual deck matching [the sample](examples/questions.example.json) |
| `bin/whisper-cli` and `model.bin` | Optional local recognition executable and multilingual model |
| `config.json` | Optional agent connection settings |
| `review/` | Private text files with per-turn notes |
| `cli/` | Optional official CLI installation for explicit credit lookups |

See [voice setup](docs/setup.md) for local recognition, agent configuration, privacy and usage limits.

## Check the implementation

```sh
corepack pnpm run lint
corepack pnpm run typecheck
corepack pnpm test
corepack pnpm exec playwright install chromium
corepack pnpm build
corepack pnpm run e2e
```

The browser suite uses a separate temporary home, a simulated microphone and intercepted SDK sockets. It requires no personal credentials or paid calls.

The coaching checks look for language cues. They cannot verify a claimed result, grade pronunciation or predict hiring decisions. This is a personal rehearsal tool.
