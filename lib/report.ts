import {
  clock,
  modeLabels,
  numberLabels,
  stageLabels,
  TARGET,
  type Report,
  type Result,
  type Lang,
} from "./types"

export function durationLabel(result: Result, lang: Lang) {
  const ko = lang === "ko"
  if (result.source === "skipped") return ko ? "건너뜀" : "Skipped"
  if (result.seconds === null)
    return result.source === "typed" ? (ko ? "직접 입력" : "Typed") : ko ? "시간 미측정" : "Untimed"
  const over = Math.max(0, Math.ceil(result.seconds - TARGET))
  return (
    clock(Math.ceil(result.seconds)) + (over ? (ko ? "  " + over + "초 초과" : "  " + over + "s over") : "")
  )
}
export function renderReport(r: Report) {
  const { lang, stats: s } = r
  const ko = lang === "ko"
  const when = new Date(r.date).toLocaleString(ko ? "ko-KR" : "en-US", {
    timeZone: "Asia/Seoul",
    hour12: false,
  })
  const lines = [
    "Interview Room  /  " + when + " KST",
    modeLabels[lang][r.mode] + "  /  " + r.count + (ko ? "문항" : " questions"),
    ko
      ? "구조와 숫자는 전사에서 찾은 표현입니다."
      : "Structure and numbers are cues found in the transcript.",
  ]
  for (const entry of r.results) {
    const { index, stage, question, structure, numbers, advice, tip } = entry
    lines.push(
      "",
      String(index + 1).padStart(2, "0") +
        "  " +
        stageLabels[lang][stage] +
        "  /  " +
        durationLabel(entry, lang),
      question,
    )
    if (entry.source !== "skipped") {
      lines.push(
        (ko ? "구조  " : "Structure  ") +
          structure.map((cue) => (cue.found ? "[+] " : "[ ] ") + cue.label).join("   "),
      )
      lines.push((ko ? "숫자  " : "Numbers  ") + numberLabels[lang][numbers])
    }
    lines.push((ko ? "연습  " : "Practice  ") + advice)
    if (tip) lines.push((ko ? "면접관  " : "Interviewer  ") + tip)
  }
  if (r.mode !== "local") {
    lines.push(
      "",
      "ElevenAgents  /  " +
        [
          (ko ? "연결 " : "connections ") + s.connections,
          (ko ? "음성 청크 " : "audio chunks ") + s.audio,
          (ko ? "음성 전사 " : "voice transcripts ") + s.transcripts,
          "record_answer " + s.tools,
          (ko ? "AI 꼬리 질문 " : "AI follow-ups ") + s.probes,
          ...(s.fallback ? [ko ? "로컬로 전환" : "Switched to local"] : []),
        ].join("  /  "),
    )
  }
  return lines.join("\n") + "\n"
}
