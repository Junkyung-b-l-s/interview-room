import { test, expect, type Page } from "@playwright/test"
import { toWav } from "../../lib/audio"
import examples from "../../examples/questions.example.json"

const silence = Buffer.from(toWav([new Float32Array(4800)], 16000))
const canary = "private rehearsal words 424242"
const track = async (page: Page) => {
  await page.route("**/api/speak", (r) =>
    r.fulfill({ status: 200, body: silence, contentType: "audio/wav" }),
  )
  await page.addInitScript(() => {
    const tracks: MediaStreamTrack[] = []
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await get(constraints)
      tracks.push(...stream.getTracks())
      return stream
    }
    Object.assign(window, { testTracks: tracks })
  })
}
const waitForQuestion = async (page: Page) => {
  await page.goto("/")
  await expect(page.getByTestId("start")).toBeVisible()
}
async function typeAnswer(page: Page, text: string, send = false) {
  const field = page.locator("textarea")
  await field.fill(text)
  await page.getByRole("button", { name: send ? "Send to AI" : "답변 마치기", exact: true }).click()
}

test.beforeEach(async ({ page }) => {
  await track(page)
})

test("local session rotates the deck, asks exactly one follow-up and stores only notes", async ({
  page,
}) => {
  const sockets: string[] = []
  page.on("websocket", (w) => sockets.push(w.url()))
  await waitForQuestion(page)
  await expect(page.getByTestId("mode-live")).toBeDisabled()
  await page.getByRole("combobox").selectOption("5")
  await page.getByRole("button", { name: "직접 입력으로 시작" }).click()
  for (const i of [5, 0, 1]) {
    const q = examples.questions[i].ko
    await expect(page.getByTestId("prompt")).toHaveText(q.question)
    await typeAnswer(page, "제가 절차를 바꿔 시간을 10% 줄였습니다. " + canary)
    await expect(page.getByTestId("prompt")).toHaveText(q.probe)
    await typeAnswer(page, "기존 데이터와 비교했습니다.")
  }
  await expect(page.locator(".note")).toHaveCount(6)
  await expect(page.locator(".saved")).toContainText("저장했습니다")
  await expect(page.locator(".review")).not.toContainText(canary)
  await page.reload()
  await page.getByRole("button", { name: "연습 기록" }).click()
  await expect(page.locator("dialog pre").first()).toContainText("수치와 단위")
  await expect(page.locator("dialog pre").first()).not.toContainText(canary)
  await page.keyboard.press("Escape")
  await expect(page.locator("dialog")).toHaveCount(0)
  expect(sockets).toEqual([])
})

test("microphone rejection still supports a complete typed practice", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("denied", "NotAllowedError")
    }
  })
  await waitForQuestion(page)
  await page.getByRole("button", { name: "1문항", exact: true }).click()
  await page.getByTestId("start").click()
  await expect(page.locator(".notice")).toContainText("마이크")
  await typeAnswer(page, "첫 번째 답입니다.")
  await typeAnswer(page, "두 번째 답입니다.")
  await expect(page.locator(".note")).toHaveCount(2)
})

test("rejected cross-site requests, invalid audio and extra transcript fields", async ({ request }) => {
  const host = "http://interview.localhost:4399"
  const valid = { origin: host, "x-interview-room": "1" }
  for (const origin of ["null", "https://example.org", host + "0"]) {
    const res = await request.post("/api/setup", { headers: { ...valid, origin }, data: {} })
    expect(res.status()).toBe(403)
  }
  const a = await request.post("/api/transcribe", {
    headers: { ...valid, "x-language": "ko", "content-type": "audio/wav" },
    data: Buffer.alloc(6000),
  })
  expect(a.status()).toBe(400)
  const b = await request.post("/api/review", { headers: valid, data: { transcript: "private" } })
  expect(b.status()).toBe(400)
  const response = await request.post("/api/setup", { headers: valid, data: {} })
  expect(response.headers()["cache-control"]).toContain("no-store")
  const setup = await response.json()
  expect(setup.source).toBe("example")
  expect(setup.cloud).toBe(false)
  expect(setup).not.toHaveProperty("agentId")
})

test("late file-write failure is recoverable and a fresh start is clean", async ({ page }) => {
  let saves = 0
  await page.route("**/api/review", (r) => (++saves === 1 ? r.fulfill({ status: 503 }) : r.continue()))
  await waitForQuestion(page)
  await page.getByRole("button", { name: "직접 입력으로 시작" }).click()
  await typeAnswer(page, "개선 작업에 참여했습니다.")
  await page.getByRole("button", { name: "면접 끝내기" }).click()
  await expect(page.locator(".note")).toHaveCount(1)
  await page.getByRole("button", { name: "저장 실패. 다시 저장하기" }).click()
  await expect(page.locator(".saved")).toContainText("저장했습니다")
  await page.getByRole("button", { name: "다시 연습" }).click()
  await expect(page.getByTestId("clock")).toContainText("00:00")
  await expect(page.getByTestId("prompt")).toHaveText(examples.questions[0].ko.question)
  expect(saves).toBe(2)
})

for (const width of [320, 390, 768, 1130]) {
  test("layout and choices remain visible at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 812 })
    await waitForQuestion(page)
    for (const locale of ["EN", "한국어"]) {
      await page.getByRole("button", { name: locale, exact: true }).click()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await expect(page.getByTestId("start")).toBeInViewport()
      await expect(page.getByTestId("prompt")).toHaveText(
        examples.questions[0][locale === "EN" ? "en" : "ko"].question,
      )
    }
  })
}

// Exercise the installed SDK against an intercepted socket. No network call or paid API request.
async function mockAgent(page: Page) {
  await page.route("**/api/setup", async (r) => {
    const upstream = await r.fetch()
    await r.fulfill({ json: { ...(await upstream.json()), cloud: true, cloudCalls: 1, liveSeconds: 30 } })
  })
  await page.route("**/api/connect", (r) => r.fulfill({ json: { agentId: "local-test-fixture" } }))
  const replies: string[] = [],
    inputs: string[] = [],
    languages: string[] = []
  let audio = 0,
    closed = false
  await page.routeWebSocket(/^wss?:\/\//, (ws) => {
    const send = (msg: unknown) => {
      if (!closed) ws.send(JSON.stringify(msg))
    }
    ws.onClose(() => {
      closed = true
    })
    let id = 0,
      voiceMode = true
    const prompt = (text: string) => {
      id++
      send({ type: "agent_response", agent_response_event: { agent_response: text, event_id: id } })
      if (voiceMode)
        send({
          type: "audio",
          audio_event: { event_id: id, audio_base_64: Buffer.alloc(9600, 3).toString("base64") },
        })
    }
    const tool = () => {
      const event = {
        type: "client_tool_call",
        client_tool_call: {
          tool_call_id: "local-" + id,
          tool_name: "record_answer",
          parameters: { tip: "Give the baseline." },
        },
      }
      send(event)
      if (voiceMode) send(event)
    }
    let answered = 0
    ws.onMessage((raw) => {
      const m = JSON.parse(raw.toString())
      if (m.type === "conversation_initiation_client_data") {
        voiceMode = !m.conversation_config_override?.conversation?.text_only
        languages.push(m.conversation_config_override.agent.language)
        send({
          type: "conversation_initiation_metadata",
          conversation_initiation_metadata_event: {
            conversation_id: "local",
            agent_output_audio_format: "pcm_16000",
            user_input_audio_format: "pcm_16000",
          },
        })
        setTimeout(() => prompt(m.dynamic_variables.opening_question), 200)
      }
      if (m.user_audio_chunk) {
        audio++
        if (audio % 80 === 0 && answered < 2) {
          answered++
          send({
            type: "user_transcript",
            user_transcription_event: { event_id: id, user_transcript: "I cut costs by 20%." },
          })
          tool()
        }
      }
      if (m.type === "user_message") {
        inputs.push(m.text)
        tool()
      }
      if (m.type === "client_tool_result") {
        replies.push(m.result)
        if (m.result === "PROBE") setTimeout(() => prompt("Which costs did you cut?"), 100)
        else if (m.result.startsWith("NEXT ")) setTimeout(() => prompt(m.result.slice(5)), 100)
      }
    })
  })
  return { replies, inputs, languages, audio: () => audio, closed: () => closed }
}

test("text mode sends only the approved text and uses one real SDK tool result", async ({ page }) => {
  const server = await mockAgent(page)
  await waitForQuestion(page)
  await page.getByRole("button", { name: "EN", exact: true }).click()
  await page.getByTestId("mode-coach").click()
  await page.getByRole("button", { name: "1", exact: true }).click()
  await page.getByRole("button", { name: "Start by typing" }).click()
  await page.locator("textarea").fill("first draft")
  expect(server.inputs).toEqual([])
  await typeAnswer(page, "I cut costs by 20%.", true)
  await expect(page.getByTestId("prompt")).toHaveText("Which costs did you cut?")
  await page.locator("textarea").fill("We used last year's spend as a baseline.")
  await page.getByRole("button", { name: "Finish answer" }).click()
  await expect(page.locator(".note")).toHaveCount(2)
  await expect(page.getByTestId("review")).toContainText("Give the baseline.")
  expect(server.languages).toEqual(["en"])
  expect(server.audio()).toBe(0)
  expect(server.inputs).toEqual(["I cut costs by 20%."])
  expect(server.replies).toEqual(["PROBE"])
  expect(server.closed()).toBe(true)
})

test("live mode handles duplicate tool attempts and returns the next local question", async ({ page }) => {
  const server = await mockAgent(page)
  await waitForQuestion(page)
  await page.getByRole("button", { name: "EN", exact: true }).click()
  await page.getByTestId("mode-live").click()
  await page.getByTestId("start").click()
  await expect(page.getByTestId("prompt")).toHaveText(examples.questions[1].en.question, { timeout: 13000 })
  expect(server.replies).toEqual(["PROBE", "WAIT", "NEXT " + examples.questions[1].en.question, "WAIT"])
  await page.getByRole("button", { name: "End session" }).click()
  await expect(page.locator(".note")).toHaveCount(2)
  await expect.poll(() => server.closed()).toBe(true)
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { testTracks: MediaStreamTrack[] }).testTracks.every(
          (t) => t.readyState === "ended",
        ),
      ),
    )
    .toBe(true)
})
test("ending during a spoken response keeps the answer and closes the mic", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const audio = new AudioContext()
      await audio.resume()
      const dest = audio.createMediaStreamDestination()
      const tone = audio.createOscillator()
      tone.connect(dest)
      tone.start()
      Object.assign(window, { endTracks: dest.stream.getTracks(), testAudio: audio })
      return dest.stream
    }
  })
  await page.route("**/api/setup", async (route) => {
    const upstream = await route.fetch()
    await route.fulfill({ json: { ...(await upstream.json()), localStt: true, localTts: true } })
  })
  let requested = 0
  await page.route("**/api/transcribe", async (route) => {
    requested++
    expect(route.request().headers()["content-type"]).toBe("audio/wav")
    await route.fulfill({ json: { text: "제가 운영 비용을 15% 줄였습니다." } })
  })
  await waitForQuestion(page)
  await page.getByTestId("start").click()
  await expect(page.getByTestId("clock")).toContainText("00:01")
  await page.getByRole("button", { name: "면접 끝내기" }).click()
  await expect(page.locator(".note")).toHaveCount(1)
  await expect(page.locator(".note")).toContainText("수치와 단위")
  expect(requested).toBe(1)
  expect(
    await page.evaluate(() =>
      (window as unknown as { endTracks: MediaStreamTrack[] }).endTracks.every(
        (track) => track.readyState === "ended",
      ),
    ),
  ).toBe(true)
})

test("ending during typed input keeps only feedback for the open turn", async ({ page }) => {
  await waitForQuestion(page)
  await page.getByRole("button", { name: "직접 입력으로 시작" }).click()
  await page.locator("textarea").fill(canary + " 이전보다 반품을 15% 줄였습니다.")
  await page.getByRole("button", { name: "면접 끝내기" }).click()
  await expect(page.locator(".note")).toHaveCount(1)
  await expect(page.locator(".note")).toContainText("수치와 단위")
  await expect(page.getByTestId("review")).not.toContainText(canary)
})

test("credit lookup is explicit and shows only the remaining count", async ({ page }) => {
  let lookups = 0
  await page.route("**/api/setup", async (r) => {
    const upstream = await r.fetch()
    await r.fulfill({ json: { ...(await upstream.json()), hasMeter: true, cloud: true } })
  })
  await page.route("**/api/credits", (r) => {
    lookups++
    return r.fulfill({ json: { remaining: 52 } })
  })
  await waitForQuestion(page)
  expect(lookups).toBe(0)
  await page.getByTestId("credits").click()
  await expect(page.getByTestId("credits")).toContainText("52 크레딧")
  expect(lookups).toBe(1)
})
