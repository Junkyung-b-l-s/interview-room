import { z } from "zod"

export const locales = ["ko", "en"] as const
export const kinds = ["case", "why", "design", "closing"] as const
export type Lang = (typeof locales)[number]
export type Kind = (typeof kinds)[number]
export type Mode = "local" | "coach" | "live"
export type Stage = "main" | "probe"
export const ask = z
  .string()
  .trim()
  .min(2)
  .max(360)
  .regex(/^[^\n\r\0{}]+$/)
const translation = z
  .object({ topic: z.string().trim().min(1).max(60), question: ask, probe: ask })
  .strict()
export const questionSchema = z.object({ kind: z.enum(kinds), ko: translation, en: translation }).strict()
export const bankSchema = z
  .object({ version: z.literal(1), questions: z.array(questionSchema).min(1).max(60) })
  .strict()
export type Question = z.infer<typeof questionSchema>
export interface Setup {
  source: "personal" | "example"
  questions: Question[]
  localStt: boolean
  localTts: boolean
  hasMeter: boolean
  cloud: boolean
  liveSeconds: number
  cloudCalls: number
}
export const statsSchema = z
  .object({
    connections: z.number().int().nonnegative(),
    audio: z.number().int().nonnegative(),
    transcripts: z.number().int().nonnegative(),
    tools: z.number().int().nonnegative(),
    probes: z.number().int().nonnegative(),
    fallback: z.boolean(),
  })
  .strict()
export type Stats = z.infer<typeof statsSchema>
export function freshStats(): Stats {
  return { connections: 0, audio: 0, transcripts: 0, tools: 0, probes: 0, fallback: false }
}
export const resultSchema = z
  .object({
    index: z.number().int().min(0).max(59),
    stage: z.enum(["main", "probe"]),
    question: z.string().min(1).max(400),
    seconds: z.number().min(0).max(3600).nullable(),
    source: z.enum(["whisper", "agent", "typed", "skipped"]),
    structure: z.array(z.object({ label: z.string().max(50), found: z.boolean() }).strict()).max(3),
    numbers: z.enum(["metric", "number", "date", "none"]),
    advice: z.string().max(360),
    tip: z.string().max(160).optional(),
  })
  .strict()
export type Result = z.infer<typeof resultSchema>
export const reportSchema = z
  .object({
    version: z.literal(1),
    lang: z.enum(locales),
    mode: z.enum(["local", "coach", "live"]),
    date: z.iso.datetime(),
    count: z.number().int().min(1).max(60),
    results: z.array(resultSchema).min(1).max(120),
    stats: statsSchema,
  })
  .strict()
export type Report = z.infer<typeof reportSchema>
export const TARGET = 120
export const LIMIT = 300
export function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds))
  return [Math.floor(whole / 60), whole % 60].map((v) => String(v).padStart(2, "0")).join(":")
}
export const numberLabels = {
  ko: { metric: "수치와 단위", number: "숫자만 언급", date: "날짜만 언급", none: "수치 없음" },
  en: { metric: "Number with a unit", number: "Number only", date: "Date only", none: "No number" },
} as const
export const modeLabels = {
  ko: { local: "로컬 연습", coach: "AI 꼬리 질문", live: "실시간 면접" },
  en: { local: "Local practice", coach: "AI follow-up", live: "Live interview" },
} as const
export const stageLabels = {
  ko: { main: "본질문", probe: "꼬리 질문" },
  en: { main: "Main question", probe: "Follow-up" },
} as const
