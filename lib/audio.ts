import { post } from "./http"
import { LIMIT, TARGET, type Lang } from "./types"

export function toWav(frames: Float32Array[], rate: number) {
  const length = frames.reduce((n, frame) => n + frame.length, 0)
  const samples = new Float32Array(length)
  let offset = 0
  for (const frame of frames) {
    samples.set(frame, offset)
    offset += frame.length
  }
  const count = Math.floor((length * 16000) / rate)
  const wav = new ArrayBuffer(44 + count * 2)
  const v = new DataView(wav)
  const str = (i: number, s: string) => {
    for (let j = 0; j < s.length; j++) v.setUint8(i + j, s.charCodeAt(j))
  }
  const short = (i: number, n: number) => v.setUint16(i, n, true)
  const long = (i: number, n: number) => v.setUint32(i, n, true)
  str(0, "RIFF")
  long(4, 36 + count * 2)
  str(8, "WAVEfmt ")
  long(16, 16)
  short(20, 1)
  short(22, 1)
  long(24, 16000)
  long(28, 32000)
  short(32, 2)
  short(34, 16)
  str(36, "data")
  long(40, count * 2)
  let start = 0
  for (let i = 0; i < count; i++) {
    const end = Math.min(length, Math.floor(((i + 1) * rate) / 16000))
    let sum = 0
    for (let j = start; j < end; j++) sum += samples[j]
    const value = end > start ? sum / (end - start) : samples[start]
    v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, value)) * 32767), true)
    start = end
  }
  return wav
}
export function rms(samples: Float32Array) {
  let power = 0
  for (const n of samples) power += n * n
  return Math.sqrt(power / Math.max(1, samples.length))
}
export const elapsed = (start: number | null, end: number) =>
  start === null ? 0 : Math.max(0, (end - start) / 1000)
export const pastTarget = (seconds: number) => seconds > TARGET

// A clock starts on speech, not when the interviewer starts playing.
export class AnswerClock {
  first: number | null = null
  last: number | null = null
  private count = 0
  heard(now: number) {
    this.first ??= now
    this.last = now
  }
  feed(level: number, now: number) {
    this.count = level > 0.011 ? this.count + 1 : 0
    if (this.count >= 2) this.heard(now)
  }
  read(now: number) {
    return elapsed(this.first, now)
  }
  speechSpan() {
    return this.last === null ? 0 : elapsed(this.first, this.last)
  }
}

export class Sound {
  context: AudioContext
  private node?: AudioWorkletNode
  private mic?: MediaStream
  private output?: AudioBufferSourceNode
  private utterance?: SpeechSynthesisUtterance
  private playingDone?: () => void
  private frames: Float32Array[] = []
  private taking = false
  private beforeSpeech = 0
  private closed = false
  private load?: AbortController
  clock = new AnswerClock()
  level = 0
  onLost: () => void = () => {}
  constructor() {
    this.context = new AudioContext()
    void this.context.resume().catch(() => {})
  }
  async open() {
    const mic = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    })
    if (this.closed) {
      mic.getTracks().forEach((t) => t.stop())
      return
    }
    this.mic = mic
    mic.getAudioTracks()[0].onended = () => {
      if (!this.closed) this.onLost()
    }
    await this.context.audioWorklet.addModule("/listen.js")
    if (this.closed) return
    this.node = new AudioWorkletNode(this.context, "interview-capture")
    this.node.port.onmessage = (event: MessageEvent<Float32Array>) => {
      if (!this.taking || this.closed) return
      this.level = rms(event.data)
      const now = performance.now()
      this.clock.feed(this.level, now)
      if (this.clock.first === null) {
        if (++this.beforeSpeech > Math.ceil((0.55 * this.context.sampleRate) / 2048)) this.frames.shift()
      } else if (this.clock.read(now) > LIMIT + 1) return
      this.frames.push(event.data)
    }
    const input = this.context.createMediaStreamSource(mic)
    const quiet = this.context.createGain()
    quiet.gain.value = 0
    input.connect(this.node).connect(quiet).connect(this.context.destination)
  }
  begin() {
    this.frames = []
    this.beforeSpeech = 0
    this.clock = new AnswerClock()
    this.level = 0
    this.taking = true
  }
  finish(encode = false) {
    this.taking = false
    const frames = this.frames
    this.frames = []
    this.level = 0
    return encode ? toWav(frames, this.context.sampleRate) : null
  }
  cancelPlayback() {
    this.load?.abort()
    this.load = undefined
    if (this.utterance) {
      speechSynthesis.cancel()
      this.utterance = undefined
    }
    if (this.output) {
      try {
        this.output.stop()
      } catch {}
      this.output = undefined
    }
    this.playingDone?.()
    this.playingDone = undefined
  }
  async read(text: string, lang: Lang, macTts: boolean) {
    this.cancelPlayback()
    const ctrl = new AbortController()
    this.load = ctrl
    if (macTts) {
      try {
        const audio = await (await post("speak", { text, lang }, ctrl.signal)).arrayBuffer()
        const buffer = await this.context.decodeAudioData(audio)
        if (ctrl.signal.aborted || this.closed) return false
        const output = this.context.createBufferSource()
        output.buffer = buffer
        output.connect(this.context.destination)
        this.output = output
        await new Promise<void>((resolve) => {
          this.playingDone = resolve
          output.onended = resolve.bind(null, undefined)
          output.start()
        })
        if (ctrl.signal.aborted) return false
        this.output = undefined
        return true
      } catch {
        if (ctrl.signal.aborted) return false
      }
    }
    if (this.closed || !("speechSynthesis" in window)) return false
    const voice = speechSynthesis
      .getVoices()
      .find((v) => v.localService && v.lang.toLowerCase().startsWith(lang))
    if (!voice) return false
    const u = new SpeechSynthesisUtterance(text)
    this.utterance = u
    u.voice = voice
    u.lang = voice.lang
    u.rate = 0.96
    return new Promise<boolean>((resolve) => {
      const end = (ok: boolean) => {
        window.clearTimeout(guard)
        resolve(ok)
      }
      const guard = window.setTimeout(() => {
        this.cancelPlayback()
        end(false)
      }, 35000)
      this.playingDone = () => end(false)
      u.onend = () => end(true)
      u.onerror = () => end(false)
      speechSynthesis.speak(u)
    })
  }
  chime() {
    if (this.closed) return
    const oscillator = this.context.createOscillator(),
      volume = this.context.createGain(),
      now = this.context.currentTime
    oscillator.type = "sine"
    oscillator.frequency.value = 660
    volume.gain.setValueAtTime(0, now)
    volume.gain.linearRampToValueAtTime(0.055, now + 0.015)
    volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.38)
    oscillator.connect(volume).connect(this.context.destination)
    oscillator.start(now)
    oscillator.stop(now + 0.4)
  }
  close() {
    if (this.closed) return
    this.closed = true
    this.finish()
    this.cancelPlayback()
    this.node?.port.close()
    this.node?.disconnect()
    this.mic?.getTracks().forEach((t) => t.stop())
    void this.context.close().catch(() => {})
  }
}
