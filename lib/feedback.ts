import { TARGET, type Kind, type Lang, type Result } from "./types"

// A date and a quantity are different hints. Neither verifies an achievement.
const date =
  /\b(?:19|20)\d{2}[-/.]\d{1,2}(?:[-/.]\d{1,2})?|(?:19|20)\d{2}\s*년(?:\s*\d{1,2}월)?(?:\s*\d{1,2}일)?|\b(?:in|since|during|by|from|to)\s+(?:19|20)\d{2}\b/gi
const metric =
  /(?:[$₩€£]\s*\d|\d(?:[.,]\d+)*\s*(?:%|퍼센트|프로(?!젝)|배(?!우)|명|건|원|만원|억원|시간|분(?:씩|을|에|으로|이|의|만|간|$|\s)|초|회|개(?:월|를|씩|의|로|가|$|\s)|주(?:일|간|가|로|에|$|\s)|달|일(?:간|을|이|로|에|$|\s)|년(?:간|이|만|에|$|\s)|점|대(?:를|가|로|$|\s)|곳|천만|억|조원|percent\b|x\b|pp\b|percent(?:age)? points?\b|users?\b|people\b|customers?\b|hours?\b|minutes?\b|seconds?\b|projects?\b|days?\b|months?\b|weeks?\b|years?\b|dollars?\b|million\b|billion\b|times\b|cases?\b|orders?\b|employees?\b|engineers?\b|teams?\b))/i
const wordMetric =
  /(?:^|\s)(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|스무|서른|[일이삼사오육칠팔구]?[십백천만][일이삼사오육칠팔구십백천만]*|[일이삼사오육칠팔구])\s*(?:퍼센트|배|명|건|개(?:월|를|씩|로|의|가|$|\s)|원|만원|억원|시간|주일|주(?:간|로|에|$|\s)|달|개월|년간|점)|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)\s+(?:percent|times|hours?|days?|weeks?|months?|years?|people|customers?|users?|employees?|dollars?|thousand|million|billion|engineers?|minutes?|seconds?|cases?|teams?)\b/i

export function detectNumbers(input: string): Result["numbers"] {
  const text = input.normalize("NFKC").replace(/(\d),(?=\d{3})/g, "$1")
  const stripped = text.replace(date, " ")
  if (metric.test(stripped) || wordMetric.test(stripped)) return "metric"
  const rest = stripped.replace(/\b(?:19|20)\d{2}\b/g, " ")
  if (/\d/.test(rest)) return "number"
  return rest !== text ? "date" : "none"
}

type Cue = [string, string, RegExp, string, string]
const context: Cue = [
  "상황",
  "Context",
  /당시|기존|처음|상황|문제|과제|과거|원래|배경|목표|제약|병목|고객이|부족|어려|때[ ,.]|\b(at first|initially|problem|challenge|issue|when|before|needed|goal|facing|faced|previously)\b/i,
  "무엇이 문제였는지 한 문장으로 먼저 짚어 보세요.",
  "Start with the problem in one sentence.",
]
const action: Cue = [
  "행동",
  "Action",
  /제가|저는 직접|직접|설계|주도|도입|개선했|바꿨|만들|분석|검토|비교|실행|정했|진행했|결정|구축|개발|실험|나눴|수정|정의|가르쳤|추적|자동화했|\bI\s+(?:personally\s+)?(?:built|led|chose|did|ran|worked|created|introduced|designed|launched|changed|developed|decided|tested|implemented|measured|fixed|reduced|cut|managed|started|wrote|automated|compared)\b/i,
  "팀이 한 일 중 직접 내린 결정이나 실행을 짚어 보세요.",
  "Name a decision or action you owned personally.",
]
const outcome: Cue = [
  "결과",
  "Result",
  /결과|덕분|이후|개선됐|달성|성과|배웠|상승|하락|줄였|줄었|늘었|늘렸|증가|감소|절감|향상|단축|해결했|바뀌|낮췄|높였|성공|\b(result|reduced|saved|cut|grew|increased|improved|learned|decreased|achieved|fell|dropped|rose|led to|outcome|faster|lowered|doubled|saved)\b/i,
  "그 행동 때문에 무엇이 달라졌는지 덧붙여 보세요.",
  "Close with what changed because of your action.",
]
const evidence: Cue = [
  "근거",
  "Evidence",
  /근거|확인|관찰|예를|왜냐|때문|데이터|대비|비교|사례|통해|실제로|기반|검증|실험|기준|측정|예컨대|\b(because|since|example|evidence|data|test|measured|compared|baseline|observed|saw|found|experiment|versus|from)\b/i,
  "판단의 근거가 된 사례 하나를 붙여 보세요.",
  "Give one observation that supports your reasoning.",
]
const patterns: Record<Kind, Cue[]> = {
  case: [context, action, outcome],
  why: [
    [
      "동기",
      "Motivation",
      /지원|원하|원했|관심|이유|끌렸|재미|재밌|하고 싶|필요|매력|때문|도전|잘 맞|가치|\b(interested|because|motivat|want|drawn|excites?|like|purpose|passion|enjoy|opportunity)/i,
      "지금 이 일을 선택한 이유부터 짚어 보세요.",
      "Start with why this role matters now.",
    ],
    [
      "경험",
      "Experience",
      /경험|직접|했던|이전|과거|해 봤|해봤|해 온|담당|과정|했습|\b(experience|previous|previously|worked|built|led|last role|past|years|learned)\b/i,
      "그 이유와 맞닿은 경험을 하나만 붙여 보세요.",
      "Link one previous experience to that motivation.",
    ],
    [
      "기여",
      "Contribution",
      /기여|보탬|적용|풀고|해결|수 있|하겠|만들고|활용|도울|바꾸고|겠습니다|\b(contribute|bring|apply|help|will|can|would|solve|improve)\b/i,
      "합류하면 어떤 문제를 풀 수 있는지 연결해 보세요.",
      "Name the problem you could solve for this team.",
    ],
  ],
  design: [
    [
      "기준",
      "Criteria",
      /기준|우선|목표|비용|리스크|위험|영향|정의|중요|오류|가치|정확도|\b(priority|goal|criteria|threshold|risk|cost|impact|target|define|standard)\b/i,
      "선택을 가르는 기준을 먼저 정해 보세요.",
      "Make the decision rule explicit.",
    ],
    [
      "실행",
      "Plan",
      /먼저|그다음|다음|나누|분류|뽑|수집|설계|구성|만들|단계|진행|정리|정하|구축|선정|선택|실행|운영|\b(start|first|then|collect|build|choose|segment|select|phase|roll out|pilot)\b/i,
      "첫 단계에서 직접 할 일을 구체화해 보세요.",
      "Explain the first concrete step.",
    ],
    [
      "검증",
      "Validation",
      /확인|검증|비교|실험|측정|점검|모니터|평가|샘플|추적|지표|대조|판정|\b(test|validate|compare|measure|evaluate|review|check|monitor|sample|baseline|track|metric)\b/i,
      "어떤 신호가 보이면 계획을 바꿀지 말해 보세요.",
      "Say what you would measure before continuing.",
    ],
  ],
  closing: [
    [
      "주제",
      "Focus",
      /팀|역할|목표|과제|기대|지금|현재|첫|고객|성과|\b(team|goal|challenge|role|first|priority|success)\b/i,
      "확인하고 싶은 역할이나 과제를 하나 정해 보세요.",
      "Choose one aspect of the role to explore.",
    ],
    [
      "질문",
      "Question",
      /[?？]|궁금|나요|니까|무엇|어떻게|얼마|몇 |어떤|어느|\b(why|how|what|when|who|would you|could you)\b/i,
      "상대가 실제 사례로 답할 수 있게 물어보세요.",
      "Ask for a concrete example.",
    ],
  ],
}

type Answer = Pick<Result, "index" | "stage" | "question" | "seconds" | "source"> & {
  text: string
  kind: Kind
  lang: Lang
}
export function evaluate(a: Answer): Result {
  const { index, stage, question, seconds, source, lang, text, kind } = a
  const ko = lang === "ko"
  const numbers = detectNumbers(text)
  const cues = stage === "probe" ? [evidence, outcome] : patterns[kind]
  const structure = cues.map((c) => ({
    label: c[ko ? 0 : 1],
    found: c[2].test(text) || (c === evidence && numbers === "metric"),
  }))
  const missing = cues.find((_, i) => !structure[i].found)
  let advice: string
  if (source === "skipped") advice = ko ? "건너뛴 답변입니다." : "Skipped answer."
  else if (!text.trim()) advice = ko ? "전사가 없어 시간만 남겼습니다." : "Only the duration was captured."
  else if (seconds !== null && seconds > TARGET)
    advice = ko
      ? "결론부터 말하고 배경을 한 문장으로 줄여 보세요."
      : "Lead with the result and cut the setup to a sentence."
  else if (missing && (stage === "main" || missing === evidence)) advice = missing[ko ? 3 : 4]
  else if (stage === "main" && kind === "case" && numbers !== "metric")
    advice = ko
      ? "확인 가능한 변화가 있다면 전후 수치와 단위를 붙여 보세요."
      : "If available, give the before and after values with units."
  else if (stage === "main" && kind === "case")
    advice = ko
      ? "수치의 비교 기준과 측정 기간까지 짚어 보세요."
      : "Clarify the baseline and time window behind the number."
  else if (stage === "probe")
    advice = ko
      ? "근거 중 가장 설득력 있는 한 가지를 본답변에 옮겨 보세요."
      : "Move your strongest evidence into the main answer."
  else
    advice = ko
      ? "첫 문장에 핵심을 남기고 나머지는 사례 하나로 설명해 보세요."
      : "Keep one main point and illustrate it with a single example."
  return { index, stage, question, seconds, source, structure, numbers, advice }
}
