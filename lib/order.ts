import type { Lang, Question, Stage } from "./types"

export type Position = { index: number; stage: Stage }
export function questionsFrom(questions: Question[], start: number, count: number) {
  return questions.slice(start).concat(questions.slice(0, start)).slice(0, count)
}
export function nextPosition(at: Position, count: number): Position | null {
  if (at.stage === "main") return { index: at.index, stage: "probe" }
  if (at.index + 1 < count) return { index: at.index + 1, stage: "main" }
  return null
}
export function instruction(at: Position, deck: Question[], lang: Lang) {
  const next = nextPosition(at, deck.length)
  if (!next) return lang === "ko" ? "FINISH 감사합니다." : "FINISH Thank you."
  if (next.stage === "probe") return "PROBE"
  return "NEXT " + deck[next.index][lang].question
}
export function singleProbe(value: string, main: string, lang: Lang) {
  const clean = value.trim().replace(/\s+/g, " ")
  if (
    !/^[^?？!！{}<>]{4,200}[?？]$/.test(clean) ||
    /(?:^|\s)(?:WAIT|PROBE|NEXT|FINISH)\b|https?:|record_answer|@/i.test(clean)
  )
    return null
  if (lang === "ko" ? !/[가-힣]/.test(clean) : /[가-힣]/.test(clean)) return null
  const normalized = (s: string) => s.toLowerCase().replace(/[^\p{Letter}\p{Number}]/gu, "")
  return normalized(main) === normalized(clean) ? null : clean
}
export function coachingTip(parameters: unknown) {
  if (!parameters || typeof parameters !== "object" || !("tip" in parameters)) return
  const t = parameters.tip
  if (typeof t !== "string" || /https?:|@|\d{3}[- ]?\d{3,4}[- ]?\d{4}|[<>]/i.test(t)) return
  return t.replace(/\s+/g, " ").trim().slice(0, 160) || undefined
}
