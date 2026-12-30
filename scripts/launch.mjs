import { existsSync } from "node:fs"
import { spawn, spawnSync } from "node:child_process"
import { setTimeout as pause } from "node:timers/promises"
import { fileURLToPath } from "node:url"

process.chdir(fileURLToPath(new URL("../", import.meta.url)))
const url = "http://interview.localhost:4381/"
const local = "http://127.0.0.1:4381"
const app = "node_modules/next/dist/bin/next"

async function online() {
  try {
    const r = await fetch(local + "/api/setup", {
      method: "POST",
      headers: { origin: local, "x-interview-room": "1", "content-type": "application/json" },
      body: "{}",
      redirect: "error",
      signal: AbortSignal.timeout(2200),
    })
    const cfg = await r.json()
    return (
      r.ok &&
      Array.isArray(cfg.questions) &&
      typeof cfg.liveSeconds === "number" &&
      ["personal", "example"].includes(cfg.source)
    )
  } catch {
    return false
  }
}
function show() {
  console.log("Interview Room  " + url)
  if (process.platform === "darwin" && !process.env.INTERVIEW_NO_OPEN) spawnSync("/usr/bin/open", [url])
}
if (await online()) {
  show()
} else {
  if (!existsSync(app)) {
    console.error("Install dependencies with corepack pnpm install --frozen-lockfile")
    process.exit(1)
  }
  if (!existsSync(".next/BUILD_ID")) {
    const build = spawnSync(process.execPath, [app, "build"], { stdio: "inherit" })
    if (build.status !== 0) process.exit(1)
  }
  const server = spawn(process.execPath, [app, "start", "-H", "127.0.0.1", "-p", "4381"], {
    stdio: "inherit",
  })
  for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(signal, () => server.kill(signal))
  server.on("exit", (code) => {
    process.exitCode = code ?? 0
  })
  for (let i = 0; i < 48 && server.exitCode === null && !server.signalCode; i++) {
    await pause(250)
    if (await online()) {
      console.log("연습하는 동안 이 창을 열어 두세요. 종료하려면 Control + C를 누르세요.")
      show()
      break
    }
    if (i === 47) {
      console.error("Check the local question file, server logs and port 4381.")
      server.kill()
      process.exitCode = 1
    }
  }
}
