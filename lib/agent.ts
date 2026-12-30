import type { Conversation as Client } from "@elevenlabs/client"
import type { Lang } from "./types"
import { api } from "./http"
import { coachingTip } from "./order"

export interface AgentHandlers {
  connected: () => void
  prompt: (text: string) => void
  speaking: (active: boolean) => void
  audio: (bytes: number) => void
  speech: () => void
  user: (text: string) => void
  tool: (tip: string | undefined) => string
  ended: () => void
}

type Access = { agentId: string }

// A separate object owns every socket. Late events from a previous question are ignored.
export class InterviewAgent {
  private conversation?: Client
  private cancelled = false
  private controller = new AbortController()
  private ends?: ReturnType<typeof setTimeout>
  private stall?: ReturnType<typeof setTimeout>
  private played = false
  constructor(private callbacks: AgentHandlers) {}
  async connect(question: string, lang: Lang, seconds: number, textOnly = false) {
    this.stall = setTimeout(() => this.fault(), 16000)
    try {
      const [{ Conversation }, access] = await Promise.all([
        import("@elevenlabs/client"),
        api<Access>("connect", {}, this.controller.signal),
      ])
      if (this.cancelled) return
      const session = await Conversation.startSession({
        ...access,
        connectionType: "websocket",
        textOnly,
        dynamicVariables: { opening_question: question },
        overrides: { agent: { language: lang }, conversation: { textOnly } },
        clientTools: {
          record_answer: (args: unknown) =>
            this.cancelled ? "WAIT" : this.callbacks.tool(coachingTip(args)),
        },
        onConnect: () => {
          if (this.cancelled) return
          clearTimeout(this.stall)
          this.ends = setTimeout(() => this.fault(), seconds * 1000)
          this.callbacks.connected()
        },
        onMessage: ({ role, message }) => {
          if (this.cancelled || !message.trim()) return
          if (role === "agent") this.callbacks.prompt(message.trim())
          else if (!textOnly) this.callbacks.user(message.trim())
        },
        onAudio: (base64) => {
          if (!this.cancelled && base64) {
            this.played = true
            this.callbacks.audio(Math.floor((base64.length * 3) / 4))
          }
        },
        onModeChange: ({ mode }) => {
          if (!this.cancelled && !textOnly && (this.played || mode === "speaking"))
            this.callbacks.speaking(mode === "speaking")
        },
        onVadScore: ({ vadScore }) => {
          if (!this.cancelled && vadScore > 0.65) this.callbacks.speech()
        },
        onError: () => this.fault(),
        onDisconnect: () => this.fault(),
      })
      if (this.cancelled) {
        await session.endSession().catch(() => {})
        return
      }
      this.conversation = session
    } catch {
      this.fault()
    }
  }
  send(text: string) {
    if (this.cancelled || !this.conversation) return false
    try {
      this.conversation.sendUserMessage(text)
      return true
    } catch {
      this.fault()
      return false
    }
  }
  mute(muted: boolean) {
    if (!this.cancelled && this.conversation?.type === "voice") this.conversation.setMicMuted(muted)
  }
  private fault() {
    if (this.cancelled) return
    this.stop()
    this.callbacks.ended()
  }
  stop() {
    if (this.cancelled) return
    this.cancelled = true
    clearTimeout(this.ends)
    clearTimeout(this.stall)
    this.controller.abort()
    void this.conversation?.endSession().catch(() => {})
  }
}
