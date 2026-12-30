import { InterviewAgent } from "./agent"
import { AnswerClock, Sound, pastTarget } from "./audio"
import { api } from "./http"
import { evaluate } from "./feedback"
import { instruction, nextPosition, singleProbe, type Position } from "./order"
import {
  freshStats,
  LIMIT,
  type Lang,
  type Mode,
  type Question,
  type Report,
  type Result,
  type Setup,
  type Stats,
} from "./types"

export type Phase = "opening" | "reading" | "answering" | "transcribing" | "thinking" | "edit" | "complete"
export interface State extends Position {
  phase: Phase
  ending?: boolean
  prompt: string
  seconds: number
  level: number
  started: boolean
  remote: boolean
  remaining: number
  notice: string
  draft: string
  stats: Stats
  results: Result[]
  report?: Report
  save: "idle" | "saving" | "saved" | "failed"
}
interface Options {
  deck: Question[]
  lang: Lang
  mode: Mode
  setup: Setup
  typed: boolean
}
type Pending = { text: string; source: Result["source"]; seconds: number | null }
export class Session {
  readonly options: Options
  private date = new Date().toISOString()
  private sound?: Sound
  private silent = false
  private active = true
  private ticket = 0
  private interval?: ReturnType<typeof setInterval>
  private controller = new AbortController()
  private clock = new AnswerClock()
  private warned = false
  private voice?: InterviewAgent
  private until = 0
  private expecting: "opening" | "user" | "tool" | "next" | "closing" = "opening"
  private pending?: Pending
  private transition?: ReturnType<typeof setTimeout>
  private watchdog?: ReturnType<typeof setTimeout>
  private coachCalls = 0
  private coach?: InterviewAgent
  private editSource?: Pending
  private ui: (view: State) => void
  private state: State
  constructor(options: Options, onChange: (view: State) => void) {
    this.options = options
    this.ui = onChange
    this.state = {
      index: 0,
      stage: "main",
      phase: "opening",
      prompt: options.deck[0][options.lang].question,
      seconds: 0,
      started: false,
      level: 0,
      remote: false,
      remaining: 0,
      notice: "",
      draft: "",
      stats: freshStats(),
      results: [],
      save: "idle",
    }
  }
  private tr(ko: string, en: string) {
    return this.options.lang === "ko" ? ko : en
  }
  private update(changes: Partial<State>) {
    if (!this.active) return
    this.state = { ...this.state, ...changes }
    this.ui(this.state)
  }
  private stat(k: Exclude<keyof Stats, "fallback">) {
    this.update({ stats: { ...this.state.stats, [k]: this.state.stats[k] + 1 } })
  }
  private fallback(message: string) {
    this.update({
      stats: { ...this.state.stats, fallback: true },
      notice: message,
      remote: false,
      remaining: 0,
    })
  }
  private tick = () => {
    if (!this.active) return
    if (this.until > 0 && this.voice) {
      const remaining = Math.max(0, Math.ceil((this.until - performance.now()) / 1000))
      if (remaining !== this.state.remaining) this.update({ remaining })
    }
    if (this.state.phase !== "answering") return
    const seconds = this.clock.read(performance.now())
    this.update({ seconds, level: this.sound?.level || 0, started: this.clock.first !== null })
    if (!this.warned && pastTarget(seconds)) {
      this.warned = true
      this.sound?.chime()
    }
    if (seconds >= LIMIT) void this.submit()
  }
  async start() {
    this.update({})
    this.interval = setInterval(this.tick, 100)
    const { mode, typed, setup } = this.options
    if (!typed) {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error()
        this.sound = new Sound()
        this.sound.onLost = () => this.micUnavailable()
        await this.sound.open()
      } catch {
        if (this.active) this.micUnavailable()
        return
      }
    } else {
      try {
        this.sound = new Sound()
      } catch {}
    }
    if (!this.active) return
    if (mode === "live" && setup.cloud && !typed) this.live()
    else void this.read()
  }
  private micUnavailable() {
    if (!this.active || this.state.phase === "complete" || this.state.ending) return
    this.closeCloud()
    this.sound?.close()
    this.sound = undefined
    this.options.typed = true
    this.ticket++
    this.update({
      phase: "edit",
      draft: "",
      level: 0,
      remote: false,
      notice: this.tr(
        "마이크를 사용할 수 없습니다. 직접 입력하거나 마이크 권한을 허용한 뒤 다시 시작하세요.",
        "Mic unavailable. Type an answer or grant microphone access and restart.",
      ),
    })
  }
  private waiting() {
    clearTimeout(this.transition)
    if (!this.active || this.state.phase === "complete") return
    this.warned = false
    this.editSource = undefined
    if (this.options.typed) {
      this.update({ phase: "edit", draft: "", level: 0, started: false, seconds: 0 })
      return
    }
    this.sound?.begin()
    this.clock = this.sound?.clock ?? new AnswerClock()
    this.expecting = "user"
    this.voice?.mute(false)
    this.update({ phase: "answering", draft: "", level: 0, started: false, seconds: 0 })
  }
  private async read() {
    const id = ++this.ticket
    this.update({ phase: "reading", seconds: 0, level: 0, started: false, remote: false, remaining: 0 })
    const spoken =
      !this.silent &&
      (await this.sound
        ?.read(this.state.prompt, this.options.lang, this.options.setup.localTts)
        .catch(() => false))
    if (!this.active || id !== this.ticket) return
    if (!spoken && !this.silent) {
      this.silent = true
      this.update({
        notice: this.tr(
          "로컬 음성을 재생하지 못했습니다. 화면에서 질문을 읽어 주세요.",
          "Local voice unavailable. Read the question on screen.",
        ),
      })
    }
    this.waiting()
  }
  skipReading() {
    if (this.state.phase !== "reading" || this.voice) return
    this.ticket++
    this.sound?.cancelPlayback()
    this.waiting()
  }
  replay() {
    if (
      !["answering", "edit"].includes(this.state.phase) ||
      this.voice ||
      (this.clock.first !== null && this.state.phase === "answering")
    )
      return
    this.sound?.finish()
    this.silent = false
    void this.read()
  }
  get canCoach() {
    return (
      this.options.mode === "coach" &&
      this.options.setup.cloud &&
      this.state.stage === "main" &&
      this.coachCalls < this.options.setup.cloudCalls
    )
  }
  private commit(p: Pending, tip?: string) {
    const { index, stage, prompt } = this.state
    const { lang, deck } = this.options
    const result = evaluate({ ...p, index, stage, question: prompt, kind: deck[index].kind, lang })
    if (tip && p.source !== "skipped") result.tip = tip
    const results = [...this.state.results, result]
    const next = nextPosition(this.state, deck.length)
    if (!next) {
      this.update({ results, phase: "thinking", draft: "", level: 0 })
      return false
    }
    const q = deck[next.index][lang]
    this.update({
      ...next,
      prompt: next.stage === "probe" ? q.probe : q.question,
      phase: "thinking",
      results,
      draft: "",
      seconds: 0,
      level: 0,
      started: false,
    })
    return true
  }
  private progress(p: Pending, tip?: string, probe?: string) {
    if (!this.active || this.state.phase === "complete") return
    if (!this.commit(p, tip)) {
      this.finish()
      return
    }
    if (probe && this.state.stage === "probe") this.update({ prompt: probe })
    void this.read()
  }
  async submit() {
    if (!this.active || this.state.phase !== "answering") return
    if (this.voice) {
      if (!this.state.started) {
        this.update({
          notice: this.tr("한 문장으로 답하면 자동으로 넘어갑니다.", "Speak to advance automatically."),
        })
        return
      }
      this.voice.mute(true)
      this.update({ phase: "transcribing", level: 0 })
      this.watchdog = setTimeout(() => this.goLocal(), 5500)
      return
    }
    await this.decode()
  }
  private async decode() {
    const seconds = Math.round(this.clock.read(performance.now()) * 10) / 10
    const audio = this.sound?.finish(true)
    if (this.state.ending) this.sound?.close()
    const ticket = ++this.ticket
    this.update({ phase: "transcribing", level: 0, seconds })
    if (!this.options.setup.localStt || !audio || !this.state.started || audio.byteLength < 3244) {
      if (this.state.ending) {
        this.finishTimed(seconds)
        return
      }
      this.editSource = seconds > 0 ? { text: "", source: "whisper", seconds } : undefined
      this.update({
        phase: "edit",
        draft: "",
        notice: !this.options.setup.localStt
          ? this.tr(
              "로컬 전사가 설정되지 않았습니다. 답변을 입력하거나 시간만 남기세요.",
              "Local transcription is unavailable. Type your answer or keep the time.",
            )
          : this.tr(
              "음성을 인식하지 못했습니다. 다시 말하거나 직접 입력하세요.",
              "No speech recognized. Try again or type an answer.",
            ),
      })
      return
    }
    try {
      const { text } = await api<{ text: string }>(
        "transcribe",
        audio,
        this.controller.signal,
        this.options.lang,
      )
      if (!this.active || this.ticket !== ticket) return
      if (!text || /^\s*[[(].*[\])]\s*$/.test(text)) throw new Error()
      const answer: Pending = { text, seconds, source: "whisper" }
      if (this.state.ending) {
        this.commit(answer)
        this.finish()
        return
      }
      if (this.canCoach) {
        this.editSource = answer
        this.update({
          phase: "edit",
          draft: text,
          notice: this.tr(
            "이 질문과 아래 전사만 보내면 AI가 꼬리 질문을 합니다.",
            "Only this question and the text below go to the agent.",
          ),
        })
      } else {
        this.progress(answer)
      }
    } catch {
      if (this.active && this.ticket === ticket) {
        if (this.state.ending) {
          this.finishTimed(seconds)
          return
        }
        this.editSource = { source: "whisper", seconds, text: "" }
        this.update({
          phase: "edit",
          draft: "",
          notice: this.tr(
            "전사를 가져오지 못했습니다. 직접 입력하거나 시간만 남길 수 있습니다.",
            "Transcription unavailable. Type an answer or keep timing only.",
          ),
        })
      }
    }
  }
  private finishTimed(seconds: number) {
    if (seconds > 0) this.commit({ source: "whisper", seconds, text: "" })
    this.finish()
  }
  draft(text: string) {
    if (this.state.phase === "edit") this.update({ draft: text })
  }
  get canKeepTime() {
    return this.editSource?.seconds != null
  }
  edit() {
    if (this.voice || this.state.phase !== "answering") return
    this.sound?.finish()
    this.editSource = undefined
    this.update({ phase: "edit", draft: "", seconds: 0, level: 0 })
  }
  retry() {
    if (this.options.typed || this.state.phase !== "edit") return
    this.update({ notice: "" })
    this.waiting()
  }
  accept(text: string, allowCloud = false) {
    if (this.state.phase !== "edit") return
    const answer: Pending = this.editSource
      ? { ...this.editSource, text: text.trim() }
      : { text: text.trim(), seconds: null, source: "typed" }
    if (!answer.text && !this.editSource) return
    this.editSource = undefined
    this.update({ notice: "", draft: "" })
    if (allowCloud && this.canCoach && answer.text) this.coaching(answer)
    else this.progress(answer)
  }
  skip() {
    if (!this.active || !["answering", "edit", "reading"].includes(this.state.phase)) return
    this.ticket++
    if (this.voice) this.disconnectLive()
    this.sound?.cancelPlayback()
    this.sound?.finish()
    this.progress({ text: "", seconds: null, source: "skipped" })
  }
  private coaching(answer: Pending) {
    const { lang } = this.options
    const opening = this.state.prompt
    const id = ++this.ticket
    this.coachCalls++
    this.pending = answer
    this.update({ phase: "thinking", remote: true })
    let called = false,
      sent = false,
      done = false,
      tip: string | undefined
    const settle = (probe?: string) => {
      if (done || !this.active || id !== this.ticket) return
      done = true
      this.pending = undefined
      this.coach?.stop()
      this.coach = undefined
      this.update({ remote: false })
      if (probe) this.stat("probes")
      else
        this.fallback(
          this.tr(
            "AI 대신 이 질문에 준비된 꼬리 질문으로 이어갑니다.",
            "Continuing with the prepared follow-up.",
          ),
        )
      this.progress(answer, tip, probe)
    }
    const client = new InterviewAgent({
      connected: () => this.stat("connections"),
      audio: () => {},
      speaking: () => {},
      speech: () => {},
      user: () => {},
      prompt: (message) => {
        if (!sent) {
          sent = true
          queueMicrotask(() => {
            if (!done && !client.send(answer.text)) settle()
          })
          return
        }
        settle(singleProbe(message, opening, lang) ?? undefined)
      },
      tool: (value) => {
        if (called || !sent || done) return "WAIT"
        called = true
        tip = value
        this.stat("tools")
        return "PROBE"
      },
      ended: () => settle(),
    })
    this.coach = client
    void client.connect(opening, lang, 16, true)
  }
  private live() {
    const { lang, setup } = this.options
    this.expecting = "opening"
    const live = new InterviewAgent({
      connected: () => {
        this.stat("connections")
        this.until = performance.now() + setup.liveSeconds * 1000
        this.update({ remote: true, remaining: setup.liveSeconds })
        this.watchdog = setTimeout(() => this.goLocal(), 10000)
      },
      prompt: (message) => this.onPrompt(message),
      audio: (bytes) => {
        if (bytes > 0) this.stat("audio")
      },
      speaking: (active) => {
        if (!this.voice || this.expecting === "closing") return
        clearTimeout(this.transition)
        if (active) {
          clearTimeout(this.watchdog)
          if (this.expecting === "user" && this.state.phase === "answering" && this.clock.first === null)
            return
          if (this.expecting !== "tool") this.update({ phase: "reading", level: 0 })
        } else {
          this.transition = setTimeout(() => {
            if (
              !this.voice ||
              this.expecting === "closing" ||
              this.expecting === "tool" ||
              this.state.phase === "answering"
            )
              return
            this.waiting()
          }, 320)
        }
      },
      speech: () => {
        if (this.state.phase === "answering" && this.expecting === "user")
          this.clock.heard(performance.now())
      },
      user: (text) => {
        if (!this.voice || this.expecting === "closing") return
        this.stat("transcripts")
        if (this.expecting === "tool" && this.pending) {
          this.pending.text += " " + text
          return
        }
        if (this.expecting !== "user" && this.state.phase !== "reading") return
        clearTimeout(this.transition)
        clearTimeout(this.watchdog)
        const speaking = this.clock.speechSpan()
        const seconds = speaking > 0 ? Math.round(speaking * 10) / 10 : null
        this.sound?.finish()
        this.pending = { text, source: "agent", seconds }
        this.expecting = "tool"
        this.update({ phase: "thinking", seconds: seconds ?? 0, level: 0 })
        this.watchdog = setTimeout(() => this.goLocal(), 9000)
      },
      tool: (tip) => {
        if (!this.voice || this.expecting !== "tool" || !this.pending) return "WAIT"
        this.stat("tools")
        return this.advanceLive(tip)
      },
      ended: () => this.goLocal(),
    })
    this.voice = live
    void live.connect(this.state.prompt, lang, setup.liveSeconds)
  }
  private advanceLive(tip?: string) {
    if (!this.pending) return "WAIT"
    clearTimeout(this.watchdog)
    const reply = instruction(this.state, this.options.deck, this.options.lang)
    const pending = this.pending
    this.pending = undefined
    if (this.commit(pending, tip)) {
      this.expecting = "next"
      this.watchdog = setTimeout(() => this.goLocal(), 9000)
    } else {
      this.expecting = "closing"
      this.transition = setTimeout(() => this.finish(), 450)
    }
    return reply
  }
  private onPrompt(message: string) {
    if (!this.voice || this.expecting === "closing") return
    if (this.expecting === "tool") this.advanceLive()
    if (this.expecting === "next" && this.state.stage === "probe") {
      const base = this.options.deck[this.state.index][this.options.lang].question
      const follow = singleProbe(message, base, this.options.lang)
      if (!follow) {
        this.goLocal()
        return
      }
      this.stat("probes")
      this.update({ prompt: follow })
    } else if (this.expecting === "next" || this.expecting === "opening") {
      const norm = (s: string) => s.replace(/[^\p{N}\p{L}]/gu, "").toLowerCase()
      if (norm(this.state.prompt) !== norm(message)) {
        this.goLocal()
        return
      }
    }
  }
  private disconnectLive() {
    clearTimeout(this.transition)
    clearTimeout(this.watchdog)
    this.voice?.stop()
    this.voice = undefined
    this.until = 0
    this.update({ remote: false, remaining: 0 })
  }
  goLocal() {
    if (!this.voice || !this.active) return
    this.disconnectLive()
    this.fallback(
      this.tr(
        "실시간 연결을 닫았습니다. 남은 연습은 이 기기에서 계속합니다.",
        "Live connection closed. Practice continues on this device.",
      ),
    )
    if (this.expecting === "closing") {
      this.finish()
      return
    }
    if (this.pending) {
      const pending = this.pending
      this.pending = undefined
      this.progress(pending)
      return
    }
    if (this.state.phase === "answering") return
    if (this.state.phase === "transcribing") {
      void this.decode()
      return
    }
    void this.read()
  }
  private closeCloud() {
    this.disconnectLive()
    this.coach?.stop()
    this.coach = undefined
  }
  private stop() {
    this.ticket++
    this.controller.abort()
    this.closeCloud()
    clearInterval(this.interval)
    this.sound?.close()
    this.pending = undefined
    this.editSource = undefined
  }
  dispose() {
    this.active = false
    this.stop()
  }
  // The End button closes the network first. Finish the current turn on-device
  // even when the user leaves in the middle of a live answer.
  end() {
    if (!this.active || this.state.ending || this.state.phase === "complete") return
    const { phase, draft } = this.state
    const hadVoice = !!this.voice
    this.update({ ending: true })
    this.closeCloud()
    if ((phase === "answering" || (phase === "transcribing" && hadVoice)) && this.clock.first !== null) {
      this.update({ started: true })
      void this.decode()
      return
    }
    if (phase === "transcribing" && !hadVoice) {
      this.sound?.close()
      return
    }
    if (phase === "edit" && (draft.trim() || this.canKeepTime)) {
      this.commit(
        this.editSource
          ? { ...this.editSource, text: draft.trim() }
          : { text: draft.trim(), seconds: null, source: "typed" },
      )
    }
    this.finish()
  }
  finish() {
    if (!this.active || this.state.phase === "complete") return
    if (this.pending) {
      this.commit(this.pending)
      this.pending = undefined
    }
    this.stop()
    const report: Report = {
      version: 1,
      lang: this.options.lang,
      date: this.date,
      mode: this.options.mode,
      count: this.options.deck.length,
      results: this.state.results,
      stats: this.state.stats,
    }
    this.update({ phase: "complete", report, notice: "", draft: "", level: 0, remote: false })
    if (report.results.length) void this.save()
  }
  async save() {
    const report = this.state.report
    if (!report || this.state.save === "saving" || this.state.save === "saved") return
    this.update({ save: "saving" })
    try {
      await api("review", report)
      this.update({ save: "saved" })
    } catch {
      this.update({ save: "failed" })
    }
  }
}
