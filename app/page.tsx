"use client"

import { useEffect, useRef, useState } from "react"
import {
  ArrowRight,
  AudioLines,
  Check,
  ChevronDown,
  Clock3,
  CornerDownRight,
  FileText,
  Headphones,
  History as Recent,
  Keyboard,
  LockKeyhole,
  MessageCircle,
  Mic,
  Monitor,
  PhoneOff,
  Radio,
  RefreshCcw,
  ShieldCheck,
  SkipForward,
  Square,
  Volume2,
} from "lucide-react"
import { api } from "@/lib/http"
import { questionsFrom } from "@/lib/order"
import { Session, type State } from "@/lib/session"
import {
  clock,
  modeLabels,
  stageLabels,
  TARGET,
  type Lang,
  type Mode,
  type Question,
  type Setup,
} from "@/lib/types"
import { Orb } from "./orb"
import { History, Review } from "./report"

const pad = (n: number) => String(n).padStart(2, "0")
const modes = ["local", "coach", "live"] as const
const modeIcons = { local: Monitor, coach: MessageCircle, live: Radio }
type Item = { name: string; text: string }

export default function Home() {
  const [setup, setSetup] = useState<Setup>()
  const [loadError, setLoadError] = useState(false)
  const [lang, setLang] = useState<Lang>("ko")
  const [mode, setMode] = useState<Mode>("local")
  const [startAt, setStartAt] = useState(0)
  const [count, setCount] = useState(3)
  const [state, setState] = useState<State>()
  const [history, setHistory] = useState<Item[] | null>()
  const [historyError, setHistoryError] = useState(false)
  const [session, setSession] = useState<Session>()
  const current = useRef<Session | null>(null)
  const ko = lang === "ko"
  const active = !!state && state.phase !== "complete"
  useEffect(() => {
    const ctrl = new AbortController()
    api<Setup>("setup", {}, ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) {
          setSetup(data)
          setCount(Math.min(data.questions.length, 3))
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setLoadError(true)
      })
    const onHide = () => current.current?.finish()
    window.addEventListener("pagehide", onHide)
    return () => {
      ctrl.abort()
      current.current?.dispose()
      window.removeEventListener("pagehide", onHide)
    }
  }, [])
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.code !== "Space" ||
        event.repeat ||
        (event.target as HTMLElement)?.closest?.("input,button,summary,select,textarea,a,dialog")
      )
        return
      if (state?.phase === "answering") {
        event.preventDefault()
        void current.current?.submit()
      }
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [state?.phase])

  function start(typed: boolean) {
    if (!setup || active) return
    current.current?.dispose()
    current.current = new Session(
      { setup, lang, mode, typed, deck: questionsFrom(setup.questions, startAt, count) },
      setState,
    )
    setSession(current.current)
    void current.current.start()
  }
  function reset() {
    current.current?.dispose()
    current.current = null
    setState(undefined)
    setSession(undefined)
  }
  async function openHistory() {
    setHistory(null)
    setHistoryError(false)
    try {
      const items = await api<Item[]>("history")
      setHistory((v) => (v === undefined ? undefined : items))
    } catch {
      setHistoryError(true)
      setHistory(undefined)
    }
  }
  const deck = setup ? questionsFrom(setup.questions, startAt, count) : []
  return (
    <main>
      <header className="top">
        <div className="brand">
          <span aria-hidden="true">
            <AudioLines />
          </span>
          Interview Room
        </div>
        {active ? (
          <button className="end" disabled={state?.ending} onClick={() => session?.end()}>
            <PhoneOff />
            {state?.ending
              ? ko
                ? "마지막 답변 정리 중"
                : "Finishing up"
              : ko
                ? "면접 끝내기"
                : "End session"}
          </button>
        ) : (
          <div className="tools">
            {!state && (
              <div className="toggle" aria-label={ko ? "언어" : "Language"}>
                <button aria-pressed={ko} onClick={() => setLang("ko")}>
                  한국어
                </button>
                <button aria-pressed={!ko} onClick={() => setLang("en")}>
                  EN
                </button>
              </div>
            )}
            <button className="historyBtn" onClick={openHistory} aria-label={ko ? "연습 기록" : "History"}>
              <Recent />
              <span>{ko ? "연습 기록" : "History"}</span>
            </button>
          </div>
        )}
      </header>
      {history !== undefined && <History items={history} lang={lang} close={() => setHistory(undefined)} />}
      {historyError && (
        <p role="alert" className="warn">
          {ko ? "기록을 읽을 수 없습니다." : "Could not read history."}
        </p>
      )}
      {!setup ? (
        <div role="status" className="loading">
          {loadError ? (
            <>
              <p>질문 파일과 로컬 주소를 확인해 주세요.</p>
              <button className="secondary" onClick={() => location.reload()}>
                다시 불러오기
              </button>
            </>
          ) : (
            "질문을 불러오는 중"
          )}
        </div>
      ) : state?.report && session ? (
        <Review state={state} report={state.report} again={reset} save={() => void session.save()} />
      ) : (
        <div className="desk">
          <section
            className="stage"
            aria-label={ko ? "면접실" : "Interview"}
            data-phase={state?.phase || "ready"}
            data-stage={state?.stage || "main"}
          >
            <div className="stageBar">
              <span className="badge">
                <span className={active ? "pin lit" : "pin"} />
                {active
                  ? modeLabels[lang][state.remote ? mode : "local"]
                  : setup.source === "personal"
                    ? ko
                      ? "내 질문"
                      : "Personal set"
                    : ko
                      ? "예시 질문"
                      : "Practice set"}
              </span>
              <Timer seconds={state?.seconds || 0} ko={ko} />
            </div>
            <div className={"center " + (state?.phase === "edit" ? "editing" : "")}>
              <Orb speaking={state?.phase === "reading"} level={state?.level || 0} />
              <div className="eyebrow">
                <span>
                  {pad((state?.index || 0) + 1)} <span className="slash">/</span> {pad(count)}
                </span>
                <span className="dash" />
                {stageLabels[lang][state?.stage || "main"]}
              </div>
              <h1 id="prompt" data-testid="prompt">
                {state?.prompt || deck[0][lang].question}
              </h1>
            </div>
            <div className="controlArea">
              {state && session ? (
                <Controls state={state} session={session} />
              ) : (
                <>
                  <div className="actions">
                    <button className="primary launch" data-testid="start" onClick={() => start(false)}>
                      <Mic />
                      {ko ? "마이크 켜고 시작" : "Start with mic"}
                      <ArrowRight />
                    </button>
                    {mode !== "live" && (
                      <button
                        onClick={() => start(true)}
                        className="secondary keys"
                        aria-label={ko ? "직접 입력으로 시작" : "Start by typing"}
                        title={ko ? "직접 입력으로 시작" : "Start by typing"}
                      >
                        <Keyboard />
                      </button>
                    )}
                  </div>
                  <p className="caption">
                    {ko
                      ? "답변마다 2분에 알림을 드립니다. 말이 끝나면 다음으로 넘어가세요."
                      : "A cue sounds at two minutes. Finish each answer at your pace."}
                  </p>
                </>
              )}
            </div>
          </section>
          {state ? (
            <Progress state={state} deck={deck} lang={lang} mode={mode} />
          ) : (
            <aside className="settings">
              <h2>{ko ? "연습 설정" : "Practice settings"}</h2>
              <fieldset>
                <legend>{ko ? "진행 방식" : "Interview mode"}</legend>
                <div className="choices">
                  {modes.map((m) => {
                    const Icon = modeIcons[m]
                    const disabled = m !== "local" && !setup.cloud
                    return (
                      <button
                        key={m}
                        data-testid={"mode-" + m}
                        aria-pressed={mode === m}
                        onClick={() => setMode(m)}
                        disabled={disabled}
                      >
                        <Icon />
                        <span>
                          <b>{modeLabels[lang][m]}</b>
                          <small>
                            {disabled
                              ? ko
                                ? "에이전트 설정 필요"
                                : "Agent not configured"
                              : m === "local"
                                ? ko
                                  ? "기기에서만 처리, 크레딧 0"
                                  : "On-device, no credits"
                                : m === "coach"
                                  ? ko
                                    ? "전사 확인 후 텍스트만 전송"
                                    : "Review before sharing text"
                                  : ko
                                    ? "ElevenAgents와 직접 대화"
                                    : "Speak with ElevenAgents"}
                          </small>
                        </span>
                        <i>{mode === m && <Check />}</i>
                      </button>
                    )
                  })}
                </div>
              </fieldset>
              <fieldset>
                <legend>{ko ? "질문 수" : "Main questions"}</legend>
                <div className="lengths">
                  {[...new Set([1, Math.min(3, setup.questions.length), setup.questions.length])].map(
                    (n) => (
                      <button key={n} aria-pressed={count === n} onClick={() => setCount(n)}>
                        {n === setup.questions.length && setup.questions.length > 3
                          ? (ko ? "전체 " : "All ") + n
                          : n + (ko ? "문항" : "")}
                      </button>
                    ),
                  )}
                </div>
              </fieldset>
              <label className="pick">
                <span>{ko ? "첫 질문" : "Start with"}</span>
                <span className="selection">
                  <select value={startAt} onChange={(e) => setStartAt(Number(e.target.value))}>
                    {setup.questions.map((q, i) => (
                      <option value={i} key={i}>
                        {pad(i + 1)}　{q[lang].topic}
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </span>
              </label>
              <div className="modeInfo">
                {mode === "local" ? <ShieldCheck /> : <Headphones />}
                <p>
                  {mode === "local"
                    ? ko
                      ? "각 질문에 꼬리 질문이 하나씩 이어집니다. 음성과 답변 원문은 저장하지 않습니다."
                      : "One follow-up per question. No audio or full answer text is saved."
                    : mode === "live"
                      ? ko
                        ? "음성이 ElevenLabs로 전송됩니다. 크레딧 보호를 위해 " +
                          setup.liveSeconds +
                          "초 후 로컬로 전환합니다."
                        : "Audio goes to ElevenLabs. Switches to local after " +
                          setup.liveSeconds +
                          "s to limit usage."
                      : ko
                        ? "최대 " +
                          Math.min(count, setup.cloudCalls) +
                          "개 본답변에 ElevenAgents를 사용합니다. 전송할 때만 크레딧이 듭니다."
                        : "Use ElevenAgents on up to " +
                          Math.min(count, setup.cloudCalls) +
                          " main answers. Credits used only on send."}
                </p>
              </div>
            </aside>
          )}
        </div>
      )}
      <footer>
        <span>
          <LockKeyhole />
          {ko ? "성인용 개인 연습실" : "Private practice for adults"}
        </span>
        <span>
          {setup &&
            !setup.localStt &&
            (ko ? "로컬 전사 미설정. 직접 입력 가능" : "Local STT unavailable. Type instead.")}
        </span>
        {setup?.cloud &&
          (setup.hasMeter && !active ? <Meter ko={ko} /> : <span className="powered">ElevenAgents</span>)}
      </footer>
    </main>
  )
}
function Meter({ ko }: { ko: boolean }) {
  const [amount, setAmount] = useState<number | "waiting" | "failed">()
  async function refresh() {
    setAmount("waiting")
    try {
      setAmount((await api<{ remaining: number }>("credits")).remaining)
    } catch {
      setAmount("failed")
    }
  }
  const label =
    typeof amount === "number"
      ? ko
        ? "잔액 " + amount.toLocaleString() + " 크레딧"
        : amount.toLocaleString() + " credits left"
      : amount === "waiting"
        ? ko
          ? "잔액 조회 중"
          : "Checking balance"
        : amount === "failed"
          ? ko
            ? "잔액 다시 확인"
            : "Retry"
          : ko
            ? "잔액 확인"
            : "Check credits"
  return (
    <button
      className="balance"
      data-testid="credits"
      aria-label={"ElevenLabs " + label}
      disabled={amount === "waiting"}
      onClick={refresh}
    >
      <span className="powered">ElevenLabs</span>
      <span role="status">{label}</span>
      <RefreshCcw />
    </button>
  )
}
function Timer({ seconds, ko }: { seconds: number; ko: boolean }) {
  const late = seconds > TARGET
  return (
    <div data-testid="clock" className={"timer " + (late ? "overtime" : "")}>
      <Clock3 />
      {clock(seconds)} <span>/ 02:00</span>
      {late && <strong role="alert">{ko ? "2분 경과" : "Over 2 min"}</strong>}
    </div>
  )
}
function Controls({ state: s, session }: { state: State; session: Session }) {
  const { lang, mode } = session.options,
    ko = lang === "ko"
  const live = s.remote && mode === "live"
  const canSend = session.canCoach
  const busy = {
    opening: ko ? "마이크를 준비하고 있습니다" : "Opening microphone",
    reading: ko ? "질문을 듣고 답해 주세요" : "Listen to the question",
    thinking: ko ? "꼬리 질문을 준비하고 있습니다" : "Preparing the next question",
    transcribing: ko ? "답변을 인식하고 있습니다" : "Transcribing your answer",
    complete: "",
    edit: "",
    answering: "",
  }
  if (s.phase === "edit") return <Edit session={session} state={s} canSend={canSend} />
  return (
    <>
      {s.phase === "answering" ? (
        <>
          <div className="speaking">
            <div className="meter" aria-hidden="true">
              {Array.from({ length: 13 }, (_, i) => (
                <i
                  key={i}
                  style={{
                    height: Math.round(
                      4 +
                        Math.min(s.level * 210, 26) *
                          (0.25 + 0.75 * Math.abs(Math.sin(i * 3.8 + s.seconds * 7))),
                    ),
                  }}
                />
              ))}
            </div>
            <span>
              {s.started ? (ko ? "듣고 있습니다" : "Listening") : ko ? "말씀해 주세요" : "Speak when ready"}
            </span>
          </div>
          <div className="actions">
            {!live && !s.started && (
              <button
                className="subtle"
                onClick={() => session.replay()}
                aria-label={ko ? "다시 듣기" : "Replay"}
              >
                <Volume2 />
              </button>
            )}
            <button
              className="primary launch"
              onClick={() => void session.submit()}
              data-testid="finish-answer"
            >
              <Square fill="currentColor" />
              {ko ? "답변 마치기" : "Finish answer"}
            </button>
            {!live && (
              <button
                className="subtle"
                aria-label={ko ? "직접 입력" : "Type answer"}
                onClick={() => session.edit()}
              >
                <Keyboard />
              </button>
            )}
          </div>
          <p className="caption">
            {live
              ? ko
                ? "말을 마치면 자동으로 넘어갑니다."
                : "Advance automatically after speaking."
              : ko
                ? "답변을 마치면 버튼이나 스페이스 키를 누르세요."
                : "Press Space or the button when finished."}
          </p>
        </>
      ) : (
        <div role="status" className="busy">
          <div className="spinner" />
          {busy[s.phase]}
        </div>
      )}
      {s.notice && (
        <p role="status" className="notice">
          {s.notice}
        </p>
      )}
      <div className="links">
        {s.phase === "reading" && !live && (
          <button onClick={() => session.skipReading()}>
            <SkipForward />
            {ko ? "바로 답하기" : "Answer now"}
          </button>
        )}
        {s.phase === "answering" && (
          <button onClick={() => session.skip()}>{ko ? "이 답변 건너뛰기" : "Skip answer"}</button>
        )}
        {live && (
          <button onClick={() => session.goLocal()}>{ko ? "로컬로 전환" : "Switch to local"}</button>
        )}
      </div>
    </>
  )
}
function Edit({ session, state, canSend }: { session: Session; state: State; canSend: boolean }) {
  const ko = session.options.lang === "ko"
  const answer = state.draft
  return (
    <div className="editor">
      <label>
        {ko ? "답변" : "Your answer"}
        <textarea
          autoFocus
          maxLength={9000}
          rows={4}
          value={answer}
          onChange={(e) => session.draft(e.target.value)}
          placeholder={ko ? "여기에 답변을 입력하세요." : "Type your answer here."}
        />
      </label>
      {state.notice && (
        <p className="notice" role="status">
          {state.notice}
        </p>
      )}
      <div className="actions wrap">
        {canSend && (
          <button
            className="primary"
            disabled={!answer.trim()}
            onClick={() => session.accept(answer, true)}
          >
            <MessageCircle />
            {ko ? "AI에 보내기" : "Send to AI"}
          </button>
        )}
        <button
          className={canSend ? "secondary" : "primary"}
          disabled={!answer.trim() && !session.canKeepTime}
          onClick={() => session.accept(answer)}
        >
          {!answer.trim() && session.canKeepTime
            ? ko
              ? "시간만 남기기"
              : "Keep time only"
            : canSend
              ? ko
                ? "로컬로 계속"
                : "Keep local"
              : ko
                ? "답변 마치기"
                : "Finish answer"}
          <ArrowRight />
        </button>
      </div>
      <div className="links">
        {!session.options.typed && (
          <button onClick={() => session.retry()}>
            <RefreshCcw />
            {ko ? "다시 말하기" : "Try again"}
          </button>
        )}
        <button onClick={() => session.skip()}>{ko ? "건너뛰기" : "Skip"}</button>
      </div>
    </div>
  )
}
function Progress({
  state: s,
  deck,
  lang,
  mode,
}: {
  state: State
  deck: Question[]
  lang: Lang
  mode: Mode
}) {
  const ko = lang === "ko"
  return (
    <aside className="settings progress">
      <div className="rowTitle">
        <h2>{ko ? "면접 순서" : "Interview plan"}</h2>
        <span>
          {s.results.length} / {deck.length * 2}
        </span>
      </div>
      <div className="track">
        <div style={{ width: (s.results.length / (deck.length * 2)) * 100 + "%" }} />
      </div>
      <ol>
        {deck.map((q, i) => (
          <li className={i === s.index ? "now" : i < s.index ? "done" : ""} key={i}>
            <div className="step">{i < s.index ? <Check /> : pad(i + 1)}</div>
            <div>
              <b>{q[lang].topic}</b>
              <small>
                <CornerDownRight />
                {i === s.index
                  ? stageLabels[lang][s.stage]
                  : i < s.index
                    ? ko
                      ? "완료"
                      : "Done"
                    : ko
                      ? "본질문과 꼬리 질문"
                      : "One follow-up"}
              </small>
            </div>
          </li>
        ))}
      </ol>
      {mode !== "local" && (
        <div className="eventBox" data-testid="events">
          <b>ElevenAgents</b>
          <span>
            {s.remote
              ? mode === "live"
                ? s.remaining + (ko ? "초 후 로컬 전환" : "s until local")
                : ko
                  ? "연결 중"
                  : "Connected"
              : ko
                ? "통화 없음"
                : "Offline"}
          </span>
          <span>
            record_answer <strong>{s.stats.tools}</strong>
          </span>
        </div>
      )}
      <div className="modeInfo">
        <FileText />
        <p>
          {ko
            ? "면접이 끝나면 질문별로 답변 구조, 숫자와 길이를 정리합니다."
            : "Get structure, number and timing notes at the end of practice."}
        </p>
      </div>
    </aside>
  )
}
