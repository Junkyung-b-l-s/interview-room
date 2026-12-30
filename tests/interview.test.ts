import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { AnswerClock, pastTarget, toWav } from "../lib/audio"
import { detectNumbers, evaluate } from "../lib/feedback"
import { validWav, trusted } from "../lib/guards"
import {
  coachingTip,
  instruction,
  nextPosition,
  questionsFrom,
  singleProbe,
  type Position,
} from "../lib/order"
import { bankSchema, clock, freshStats, reportSchema, type Report } from "../lib/types"
import { renderReport } from "../lib/report"
import examples from "../examples/questions.example.json"
import tool from "../agent/record_answer.json"

const deck = bankSchema.parse(examples).questions
const base = {
  index: 0,
  stage: "main",
  kind: "case",
  source: "whisper",
  seconds: 60,
  question: "What changed?",
  lang: "en",
} as const

describe("interview order", () => {
  it("rotates once from a chosen opener", () => {
    expect(questionsFrom(deck, 5, 3)).toEqual([deck[5], deck[0], deck[1]])
    expect(new Set(questionsFrom(deck, 2, 20)).size).toBe(deck.length)
  })
  it.each([1, 3, 6])("issues one probe per main question for %i questions", (count) => {
    let cursor: Position | null = { index: 0, stage: "main" }
    const seen: string[] = []
    while (cursor && seen.length < 20) {
      seen.push(cursor.index + cursor.stage)
      cursor = nextPosition(cursor, count)
    }
    expect(seen).toEqual(Array.from({ length: count }, (_, i) => [i + "main", i + "probe"]).flat())
    expect(cursor).toBeNull()
  })
  it("returns only the next step from record_answer", () => {
    expect(instruction({ index: 0, stage: "main" }, deck, "ko")).toBe("PROBE")
    expect(instruction({ index: 0, stage: "probe" }, deck, "en")).toBe("NEXT " + deck[1].en.question)
    expect(instruction({ index: 0, stage: "probe" }, [deck[0]], "ko")).toBe("FINISH 감사합니다.")
  })
  it("uses a concrete question only once", () => {
    expect(singleProbe("How did you measure that?", base.question, "en")).toBe("How did you measure that?")
    expect(singleProbe("누가 결정했나요?", base.question, "ko")).toBe("누가 결정했나요?")
    for (const q of [
      "Next.",
      "PROBE Why this?",
      "First? Second?",
      "What changed?",
      "왜 그랬나요?",
      "https://example.com?",
    ])
      expect(singleProbe(q, base.question, "en")).toBeNull()
  })
  it("rejects malformed tools and tips containing contacts", () => {
    expect(coachingTip({ tip: " Give   an example. " })).toBe("Give an example.")
    for (const input of [
      null,
      {},
      { tip: 127 },
      { tip: "a@b.invalid" },
      { tip: "<script>" },
      { tip: "https://example.org" },
    ])
      expect(coachingTip(input)).toBeUndefined()
  })
  it("keeps the dashboard schema consistent with the app", () => {
    const converted = JSON.parse(
      execFileSync(process.execPath, ["scripts/dashboard-tool.mjs"], { encoding: "utf8" }),
    )
    expect(converted.name).toBe("record_answer")
    expect(converted.parameters.map((p: { id: string }) => p.id)).toEqual(tool.parameters.required)
    expect(converted.expects_response).toBe(true)
    expect(readFileSync("agent/prompt.txt", "utf8")).toContain(tool.name)
  })
})
describe("speaking time", () => {
  it("ignores silence before speech, includes pauses within, and excludes the final ASR delay", () => {
    const c = new AnswerClock()
    c.feed(0.005, 2000)
    c.feed(0.2, 6000)
    expect(c.read(6000)).toBe(0)
    c.feed(0.22, 6040)
    c.feed(0, 9000)
    c.heard(11940)
    expect(c.speechSpan()).toBeCloseTo(5.9)
    expect(c.read(12940)).toBeCloseTo(6.9)
  })
  it("marks overtime without ending at two minutes", () => {
    expect(pastTarget(120)).toBe(false)
    expect(pastTarget(120.01)).toBe(true)
    expect(clock(120)).toBe("02:00")
    expect(clock(127.8)).toBe("02:07")
  })
  it.each([16000, 44100, 48000])("normalises %i Hz PCM without storing a recording", (rate) => {
    const data = Buffer.from(toWav([new Float32Array(rate).fill(0.5)], rate))
    expect(validWav(data)).toBe(true)
    expect(data.length).toBe(32044)
    expect(data.readInt16LE(44)).toBe(16384)
    data.writeUInt16LE(2, 22)
    expect(validWav(data)).toBe(false)
  })
})
describe("evidence hints", () => {
  it.each([
    ["감사자를 세 명에서 한 명으로 줄였습니다.", "metric"],
    ["비용을 이십 퍼센트 절감했습니다.", "metric"],
    ["2020년 12월에는 바꿨습니다.", "date"],
    ["첫째, 나아졌습니다.", "none"],
    ["2개 프로젝트", "metric"],
    ["1년 동안 13,000건을 확인했습니다.", "metric"],
    ["I led a team of five people.", "metric"],
    ["In 2022, we cut time by 40%.", "metric"],
    ["In 2021, we launched the project.", "date"],
    ["I reduced processing time from 9 to 3 days.", "metric"],
    ["I did 2 things.", "number"],
    ["저는 프로젝트를 진행했습니다.", "none"],
    ["첫 번째 사례입니다.", "none"],
  ])("classifies %s", (s, expected) => expect(detectNumbers(s)).toBe(expected))
  it("adapts structure to question type", () => {
    const text = "When costs rose I ran a pilot and reduced spending by 12%."
    expect(evaluate({ ...base, text }).structure.every((c) => c.found)).toBe(true)
    expect(evaluate({ ...base, kind: "why", text }).structure[0].label).toBe("Motivation")
    expect(evaluate({ ...base, stage: "probe", text }).structure[0].label).toBe("Evidence")
    expect(evaluate({ ...base, text, seconds: 137 }).advice).toContain("cut the setup")
  })
  it("never persists raw answers or synthetic IDs", () => {
    const canary = "fictional private answer sentence"
    const r: Report = {
      date: new Date().toISOString(),
      lang: "en",
      mode: "local",
      count: 1,
      version: 1,
      stats: freshStats(),
      results: [evaluate({ ...base, text: canary })],
    }
    expect(JSON.stringify(r)).not.toContain(canary)
    expect(renderReport(reportSchema.parse(r))).not.toContain(canary)
    expect(reportSchema.safeParse({ ...r, transcript: canary }).success).toBe(false)
    expect(reportSchema.safeParse({ ...r, results: [{ ...r.results[0], text: canary }] }).success).toBe(
      false,
    )
    expect(renderReport(r)).toContain("01:00")
  })
})
describe("loopback boundary", () => {
  it("rejects cross-site, missing origin, unexpected host or missing app header", () => {
    const host = "interview.localhost:4381",
      valid = { host, origin: "http://" + host, "x-interview-room": "1" }
    expect(trusted(new Headers(valid))).toBe(true)
    const invalidHeaders: Record<string, string>[] = [
      { origin: "https://example.org" },
      { origin: "null" },
      { host: "0.0.0.0:4381" },
      { "x-interview-room": "" },
      { "sec-fetch-site": "cross-site" },
    ]
    for (const overrides of invalidHeaders) {
      expect(trusted(new Headers({ ...valid, ...overrides }))).toBe(false)
    }
  })
  it("keeps hidden fields and dynamic-variable tricks out of question decks", () => {
    const q = deck[0]
    const check = (value: unknown) => bankSchema.safeParse({ version: 1, questions: [value] }).success
    expect(check({ ...q, answer: "private" })).toBe(false)
    expect(check({ ...q, ko: { ...q.ko, question: "{{extra}}" } })).toBe(false)
    expect(check(q)).toBe(true)
  })
})
