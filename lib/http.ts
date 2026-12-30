import type { Lang } from "./types"

export async function post(action: string, data: unknown = {}, signal?: AbortSignal, lang?: Lang) {
  const binary = data instanceof ArrayBuffer
  const response = await fetch("/api/" + action, {
    method: "POST",
    cache: "no-store",
    credentials: "omit",
    signal,
    headers: {
      "X-Interview-Room": "1",
      "Content-Type": binary ? "audio/wav" : "application/json",
      ...(lang ? { "X-Language": lang } : {}),
    },
    body: binary ? data : JSON.stringify(data),
  })
  if (!response.ok) throw new Error("request-" + action)
  return response
}
export async function api<T>(
  action: string,
  data: unknown = {},
  signal?: AbortSignal,
  lang?: Lang,
): Promise<T> {
  return (await post(action, data, signal, lang)).json()
}
