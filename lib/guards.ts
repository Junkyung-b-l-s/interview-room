import { LIMIT } from "./types"

export const MAX_WAV = 44 + (LIMIT + 3) * 32000
export function trusted(headers: Headers) {
  const host = headers.get("host") || ""
  if (!/^(interview\.localhost|localhost|127\.0\.0\.1):[1-9]\d{0,4}$/.test(host)) return false
  if (headers.get("origin") !== "http://" + host || headers.get("x-interview-room") !== "1") return false
  const site = headers.get("sec-fetch-site")
  return !site || site === "same-origin"
}
export function validWav(data: Buffer) {
  return (
    data.length >= 44 + 3200 &&
    data.length <= MAX_WAV &&
    data.length % 2 === 0 &&
    data.toString("ascii", 0, 4) === "RIFF" &&
    data.readUInt32LE(4) === data.length - 8 &&
    data.toString("ascii", 8, 16) === "WAVEfmt " &&
    data.readUInt32LE(16) === 16 &&
    data.readUInt16LE(20) === 1 &&
    data.readUInt16LE(22) === 1 &&
    data.readUInt32LE(24) === 16000 &&
    data.readUInt32LE(28) === 32000 &&
    data.readUInt16LE(32) === 2 &&
    data.readUInt16LE(34) === 16 &&
    data.toString("ascii", 36, 40) === "data" &&
    data.readUInt32LE(40) === data.length - 44
  )
}
export async function bounded(req: Request, limit: number) {
  const reader = req.body?.getReader()
  if (!reader || Number(req.headers.get("content-length")) > limit) throw new Error("size")
  let n = 0
  const chunks: Uint8Array[] = []
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    n += value.byteLength
    if (n > limit) {
      await reader.cancel()
      throw new Error("size")
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}
