import { useState } from "react"
import {
  Check,
  ChevronDown,
  CircleCheck,
  Clock3,
  Copy,
  Download,
  Mic,
  Minus,
  RotateCcw,
  X,
} from "lucide-react"
import { durationLabel, renderReport } from "@/lib/report"
import { numberLabels, stageLabels, TARGET, type Report, type Result, type Lang } from "@/lib/types"
import type { State } from "@/lib/session"

export function TextActions({ text, ko }: { text: string; ko: boolean }) {
  const [label, labelSet] = useState("")
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      labelSet(ko ? "복사됨" : "Copied")
    } catch {
      labelSet(ko ? "다운로드 이용" : "Use download")
    }
    setTimeout(() => labelSet(""), 2200)
  }
  return (
    <div className="actions wrap">
      <button className="secondary" onClick={copy}>
        <Copy />
        {label || (ko ? "복사" : "Copy")}
      </button>
      <a
        className="secondary"
        href={"data:text/plain;charset=utf-8," + encodeURIComponent(text)}
        download="interview-review.txt"
      >
        <Download />
        {ko ? "텍스트 저장" : "Download"}
      </a>
    </div>
  )
}
export function Review({
  state,
  report,
  again,
  save,
}: {
  state: State
  report: Report
  again: () => void
  save: () => void
}) {
  const { lang, results, stats } = report
  const ko = lang === "ko"
  const recorded = results.filter((r) => r.source !== "skipped")
  const timed = recorded.filter((r) => r.seconds !== null)
  const over = timed.filter((r) => r.seconds! > TARGET)
  const answered = new Set(recorded.map((r) => r.index)).size
  return (
    <div className="review" data-testid="review">
      <div className="reviewTitle">
        <div>
          <div className="eyebrow">
            <CircleCheck />
            {ko ? "연습 종료" : "Practice complete"}
          </div>
          <h1>{ko ? "면접 피드백" : "Interview notes"}</h1>
          <p>
            {ko
              ? answered + "개 질문에 " + recorded.length + "번 답했습니다."
              : recorded.length + " answers across " + answered + " questions."}{" "}
            {timed.length > 0 && (ko ? "2분 초과 " + over.length + "회" : over.length + " over 2 min")}
          </p>
        </div>
        <button className="primary" onClick={again}>
          <RotateCcw />
          {ko ? "다시 연습" : "Practice again"}
        </button>
      </div>
      {results.length > 0 && (
        <>
          <div className="saveLine">
            <div className="stack">
              <p role="status" className={state.save === "failed" ? "warn" : "saved"}>
                {state.save === "saved" ? (
                  <>
                    <Check />
                    {ko ? "이 Mac에 피드백을 저장했습니다." : "Feedback saved on this computer."}
                  </>
                ) : state.save === "failed" ? (
                  <button onClick={save}>
                    {ko ? "저장 실패. 다시 저장하기" : "Save failed. Try again"}
                  </button>
                ) : ko ? (
                  "저장 중"
                ) : (
                  "Saving"
                )}
              </p>
              <p>
                {ko
                  ? "구조와 숫자는 전사에서 찾은 단서입니다."
                  : "Structure and number cues are estimated from the transcript."}
              </p>
            </div>
            <TextActions text={renderReport(report)} ko={ko} />
          </div>
          {results
            .filter((r) => r.stage === "main")
            .map((main) => (
              <section key={main.index} className="reviewCard">
                <div className="rnum">{String(main.index + 1).padStart(2, "0")}</div>
                <div className="reviewTurns">
                  {results
                    .filter((row) => row.index === main.index)
                    .map((r) => (
                      <Note lang={lang} row={r} key={r.stage} />
                    ))}
                </div>
              </section>
            ))}
        </>
      )}
      {report.mode !== "local" && (
        <details className="evidence" open>
          <summary>
            <Mic />
            ElevenAgents <span>{ko ? "세션 기록" : "Session events"}</span>
            <ChevronDown />
          </summary>
          <div className="flex flex-wrap gap-4">
            {[
              [ko ? "연결" : "Connected", stats.connections],
              [ko ? "음성 청크" : "Audio chunks", stats.audio],
              [ko ? "음성 전사" : "Voice transcripts", stats.transcripts],
              ["record_answer", stats.tools],
              [ko ? "AI 꼬리 질문" : "AI follow-ups", stats.probes],
            ].map(([name, count]) => (
              <span key={name}>
                {name} <b>{count}</b>
              </span>
            ))}
            {stats.fallback && <span>{ko ? "로컬 전환" : "Local fallback"}</span>}
          </div>
        </details>
      )}
    </div>
  )
}
function Note({ lang, row: r }: { lang: Lang; row: Result }) {
  const ko = lang === "ko"
  return (
    <div className="note">
      <div className="noteMeta">
        <span>{stageLabels[lang][r.stage]}</span>
        <span className={(r.seconds || 0) > TARGET ? "warn" : ""}>
          <Clock3 />
          {durationLabel(r, lang)}
        </span>
      </div>
      <h2>{r.question}</h2>
      {r.source !== "skipped" && (
        <>
          <div className="tags">
            {r.structure.map((c) => (
              <span key={c.label} className={c.found ? "positive" : "muted"}>
                {c.found ? <Check /> : <Minus />}
                {c.label}
              </span>
            ))}
            <span>{numberLabels[lang][r.numbers]}</span>
          </div>
          <p className="coach">{r.advice}</p>
          {r.tip && (
            <p className="suggestion">
              <b>{ko ? "면접관" : "Interviewer"}</b> {r.tip}
            </p>
          )}
        </>
      )}
    </div>
  )
}
export function History({
  items,
  close,
  lang,
}: {
  items: { name: string; text: string }[] | null
  close: () => void
  lang: Lang
}) {
  const ko = lang === "ko"
  return (
    <dialog
      className="history"
      ref={(el) => {
        if (el && !el.open) el.showModal()
      }}
      onCancel={close}
      aria-label={ko ? "연습 기록" : "History"}
    >
      <div className="historyHead">
        <h2>{ko ? "최근 연습 기록" : "Recent practice"}</h2>
        <button onClick={close} aria-label={ko ? "닫기" : "Close"}>
          <X />
        </button>
      </div>
      {items === null ? (
        <p>{ko ? "불러오는 중" : "Loading"}</p>
      ) : !items.length ? (
        <p>{ko ? "완료한 연습이 여기에 표시됩니다." : "Finished sessions will appear here."}</p>
      ) : (
        items.map(({ name, text }, i) => (
          <details open={i === 0} key={name}>
            <summary>
              {text.split("\n")[0].replace(/^Interview Room\s*\/\s*/, "")} <ChevronDown />
            </summary>
            <pre>{text}</pre>
            <TextActions text={text} ko={ko} />
          </details>
        ))
      )}
    </dialog>
  )
}
