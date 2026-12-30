import { z } from "zod"
import { ask, locales, reportSchema } from "@/lib/types"
import { balance, grant, history, saveReport, setup, speak, transcribe } from "@/lib/server"
import { MAX_WAV, bounded, trusted, validWav } from "@/lib/guards"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const headers = { "Cache-Control": "no-store, private", "Cross-Origin-Resource-Policy": "same-origin" }
const respond = (data: unknown, status = 200) => Response.json(data, { status, headers })
const invalid = () => respond({ error: "invalid" }, 400)

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  if (!trusted(request.headers)) return respond({ error: "private" }, 403)
  const { action } = await params
  try {
    const mime = request.headers.get("content-type")?.split(";")[0]
    if (action === "transcribe") {
      if (mime !== "audio/wav") return invalid()
      const lang = z.enum(locales).parse(request.headers.get("x-language"))
      const bytes = await bounded(request, MAX_WAV)
      if (!validWav(bytes)) return invalid()
      return respond({ text: await transcribe(bytes, lang, request.signal) })
    }
    if (mime !== "application/json") return invalid()
    const body = JSON.parse((await bounded(request, action === "review" ? 512000 : 4096)).toString("utf8"))
    switch (action) {
      case "setup":
        return respond(await setup())
      case "history":
        return respond(await history())
      case "credits":
        return respond(await balance(request.signal))
      case "connect": {
        const access = await grant()
        if (request.headers.get("host") !== "interview.localhost:4381")
          return respond({ error: "host" }, 403)
        return respond(access)
      }
      case "review":
        return respond(await saveReport(reportSchema.parse(body)))
      case "speak": {
        const { text, lang } = z
          .object({ text: ask, lang: z.enum(locales) })
          .strict()
          .parse(body)
        const audio = await speak(text, lang, request.signal)
        return new Response(new Uint8Array(audio), { headers: { ...headers, "Content-Type": "audio/wav" } })
      }
      default:
        return respond({ error: "missing" }, 404)
    }
  } catch (err) {
    if (
      err instanceof SyntaxError ||
      err instanceof z.ZodError ||
      (err instanceof Error && err.message === "size")
    )
      return invalid()
    return respond({ error: "unavailable" }, 503)
  }
}
