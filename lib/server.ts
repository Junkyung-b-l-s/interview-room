import { homedir, tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { constants } from "node:fs"
import { access, readFile, mkdir, mkdtemp, rm, writeFile, readdir } from "node:fs/promises"
import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { z } from "zod"
import examples from "../examples/questions.example.json"
import { bankSchema, type Lang, type Report, type Setup } from "./types"
import { renderReport } from "./report"

export function roomDir() {
  return resolve(
    /* turbopackIgnore: true */ process.env.INTERVIEW_HOME || join(homedir(), ".interview-room"),
  )
}
const reviews = () => join(roomDir(), "review")
const model = () => join(roomDir(), "model.bin")
const whisper = () => join(roomDir(), "bin", "whisper-cli")
const cli = () => join(roomDir(), "cli", "node_modules", ".bin", "elevenlabs")
const config = z
  .object({
    enabled: z.boolean().default(false),
    auth: z.literal("origin").default("origin"),
    agentId: z
      .string()
      .regex(/^agent_[a-zA-Z0-9]{12,80}$/)
      .optional(),
    liveSeconds: z.number().int().min(10).max(360).default(30),
    cloudCalls: z.number().int().min(1).max(20).default(1),
  })
  .strict()
async function jsonFile(name: string, fallback: unknown) {
  try {
    return JSON.parse(await readFile(join(roomDir(), name), "utf8")) as unknown
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return fallback
    throw new Error("configuration")
  }
}
async function settings() {
  return config.parse(await jsonFile("config.json", {}))
}
const readable = (file: string, mode = constants.R_OK) =>
  access(file, mode).then(
    () => true,
    () => false,
  )
export async function setup(): Promise<Setup> {
  const personal = await jsonFile("questions.json", undefined)
  const deck = bankSchema.parse(personal === undefined ? examples : personal)
  const c = await settings()
  return {
    questions: deck.questions,
    source: personal === undefined ? "example" : "personal",
    localStt: (await readable(whisper(), constants.X_OK)) && (await readable(model())),
    localTts: process.platform === "darwin" && (await readable("/usr/bin/say", constants.X_OK)),
    hasMeter: c.enabled && (await readable(cli(), constants.X_OK)),
    cloud: !!(c.enabled && c.agentId),
    liveSeconds: c.liveSeconds,
    cloudCalls: c.cloudCalls,
  }
}

function program(
  command: string,
  args: string[],
  data: Buffer | string,
  timeout: number,
  signal: AbortSignal,
): Promise<string> {
  return new Promise((accept, reject) => {
    if (signal.aborted) return reject(new Error("cancelled"))
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "ignore"], timeout, signal })
    let output = ""
    child.stdout.setEncoding("utf8")
    child.stdout.on("data", (piece: string) => {
      output += piece
      if (output.length > 256000) child.kill()
    })
    child.once("error", () => reject(new Error("unavailable")))
    child.once("close", (code) => (code === 0 ? accept(output) : reject(new Error("unavailable"))))
    child.stdin.on("error", () => {})
    child.stdin.end(data)
  })
}

// No caller-supplied command, model, path, API endpoint or argument flags.
export async function grant() {
  const c = await settings()
  if (!c.enabled || !c.agentId) throw new Error("disabled")
  return { agentId: c.agentId }
}
export async function balance(signal: AbortSignal) {
  const c = await settings()
  if (!c.enabled || !c.agentId) throw new Error("disabled")
  const data = await program(
    cli(),
    ["user", "subscription", "get", "--format", "json", "--no-retry"],
    "",
    22000,
    signal,
  )
  const subscription = z
    .object({
      character_limit: z.number().int().nonnegative(),
      character_count: z.number().int().nonnegative(),
    })
    .parse(JSON.parse(data))
  return { remaining: Math.max(0, subscription.character_limit - subscription.character_count) }
}
export async function speak(text: string, lang: Lang, signal: AbortSignal) {
  if (process.platform !== "darwin") throw new Error("unavailable")
  const dir = await mkdtemp(join(tmpdir(), "interview-prompt-"))
  try {
    const file = join(dir, "question.wav")
    await program(
      "/usr/bin/say",
      [
        "-v",
        lang === "ko" ? "Yuna" : "Samantha",
        "-r",
        lang === "ko" ? "169" : "158",
        "-o",
        file,
        "--file-format=WAVE",
        "--data-format=LEI16@22050",
      ],
      text.replace(/[\[\]]/g, ""),
      15000,
      signal,
    )
    return await readFile(file)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

let transcribing = false
export async function transcribe(wav: Buffer, lang: Lang, signal: AbortSignal) {
  if (transcribing) throw new Error("busy")
  transcribing = true
  try {
    const text = await program(
      whisper(),
      ["-m", model(), "-l", lang, "-nt", "-np", "-bs", "2", "-bo", "2", "-f", "-", "-otxt", "-of", "-"],
      wav,
      95000,
      signal,
    )
    return text.replace(/\s+/g, " ").trim().slice(0, 9000)
  } finally {
    transcribing = false
  }
}

export async function saveReport(report: Report) {
  await mkdir(reviews(), { mode: 0o700, recursive: true })
  const name = new Date().toISOString().replace(/[:.]/g, "-") + "-" + randomUUID().slice(0, 8) + ".txt"
  await writeFile(join(reviews(), name), renderReport(report), { mode: 0o600, flag: "wx" })
  return { name }
}
export async function history() {
  if (!(await readable(reviews()))) return []
  const entries = await readdir(reviews(), { withFileTypes: true })
  const recent = entries
    .filter((e) => e.isFile() && /^\d{4}-\d{2}-\d{2}T[0-9-]+Z-[0-9a-f]{8}\.txt$/.test(e.name))
    .map((e) => e.name)
    .sort()
    .reverse()
    .slice(0, 12)
  return Promise.all(
    recent.map(async (name) => ({
      name,
      text: (await readFile(join(reviews(), name), "utf8")).slice(0, 128000),
    })),
  )
}
