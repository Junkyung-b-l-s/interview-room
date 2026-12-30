import { spawn } from "node:child_process"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"

const root = await mkdtemp(join(tmpdir(), "practice-tests-"))
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "4399"],
  {
    env: { ...process.env, INTERVIEW_HOME: root, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: "inherit",
  },
)
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => server.kill(signal))
server.on("exit", async (code) => {
  await rm(root, { recursive: true, force: true })
  process.exitCode = code ?? 0
})
