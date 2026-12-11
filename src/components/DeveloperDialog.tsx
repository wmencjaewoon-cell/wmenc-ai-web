import { RefreshCw, Terminal } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import type { Answer, Turn } from '../core/conversation'
import { diagnosticCodes, diagnosticLabel, redactSensitive } from '../core/errors'
import type { ApiErrorDetail, SearchStatus, ToolResults } from '../core/types'
import type { NearbyRun } from './NearbyDialog'
import type { SearchRun } from './SearchView'
import { AnswerMarkdown } from './AnswerMarkdown'
import { ConnectionStatus, Dialog } from './Shell'
import type { Connection } from './Shell'
import { ANALYSIS_STATUS, DIFFICULTY, MANUAL, SEARCH_STATUS, answerText, seconds } from './presentation'

const RUN_STATUS: Record<Answer['status'], string> = {
  running: '진행 중', done: '완료', incomplete: '부분 응답', failed: '오류', cancelled: '사용자 중지',
}

const TOOL_NAMES: Record<string, string> = {
  web_search: '웹 검색', image_search: '이미지 검색', product_search: '상품 검색', weather: '날씨',
  nearby: '주변 업체', calculation: '계산', date_time: '날짜·시간', user_context: '계정 정보',
  repair_analysis: '수리 분석', repair_procedure: '검토 가이드', model: '답변 모델',
}

const DIRECT_ANSWER = new Set([
  'system_time', 'calculation', 'user_context', 'location_context', 'weather', 'nearby_search',
  'freshness_unverified', 'product_search', 'reviewed_guide',
])
const MODEL_END = new Set(['stop', 'length', 'max_tokens', 'repetition'])

function modelCall(answer: Answer) {
  const trace = answer.analysis?.diagnostics
  if (trace) {
    if (!trace.attempts.length) return '호출 없음'
    return trace.attempts.some(attempt => !attempt.error_code) ? '호출함' : '호출 시도'
  }
  const chat = answer.chat
  if (!chat) return '확인 불가'
  const runs = chat.tools?.runs ?? []
  const reason = chat.done_reason ?? ''
  if (runs.some(run => run.name === 'model' || run.name === 'repair_analysis') || MODEL_END.has(reason)) return '호출함'
  if (DIRECT_ANSWER.has(reason)) return '호출 없음'
  return '확인 불가'
}

function Metric({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>
}

function Codes({ values }: { values: unknown[] }) {
  const codes = diagnosticCodes(values)
  return codes.length ? codes.map(code => <code key={code}>{code}</code>) : '—'
}

function ErrorMetrics({ error }: { error: ApiErrorDetail }) {
  return <>
    <Metric label="요청 오류 코드"><Codes values={[error.code, ...(error.validationCodes ?? [])]} /></Metric>
    {error.status && <Metric label="HTTP 상태">{error.status}</Metric>}
  </>
}

function Metrics({ answer }: { answer: Answer }) {
  const trace = answer.analysis?.diagnostics
  const status = answer.analysis?.status
  const repairCodes = answer.chat?.repair_result?.validation_failure_codes
  return <dl className="metrics">
    <Metric label="응답 상태">{status ? ANALYSIS_STATUS[status] : RUN_STATUS[answer.status]}</Metric>
    <Metric label="답변 모델 호출 여부">{modelCall(answer)}</Metric>
    <Metric label="모델 이름">{diagnosticLabel(trace?.model ?? answer.chat?.model) ?? '—'}</Metric>
    <Metric label={answer.analysis ? 'Core 소요 시간' : '브라우저 요청 시간'}>{seconds(answer.analysis?.elapsed_seconds ?? answer.elapsedSeconds)}</Metric>
    <Metric label="입력 토큰">{trace?.input_tokens?.toLocaleString('ko-KR') ?? '—'}</Metric>
    <Metric label="출력 토큰">{trace?.output_tokens?.toLocaleString('ko-KR') ?? '—'}</Metric>
    <Metric label="진단 유형">{diagnosticLabel(trace?.diagnosis_type) ?? '—'}</Metric>
    {trace?.model_assessment && <Metric label="모델 진단 유형">{diagnosticLabel(trace.model_assessment) ?? '—'}</Metric>}
    {trace && <Metric label="진단 추정 난이도">{DIFFICULTY[trace.difficulty]}</Metric>}
    {trace && <Metric label="상세 안내 검증">{MANUAL[trace.manual_status]}</Metric>}
    {trace?.guide_id && <Metric label="검토 가이드">{diagnosticLabel(trace.guide_id) ?? '—'}</Metric>}
    {(trace || repairCodes?.length) && <Metric label="검증 실패 코드"><Codes values={trace?.validation_failure_codes ?? repairCodes ?? []} /></Metric>}
    <Metric label="응답 종료 사유"><Codes values={[answer.chat?.done_reason ?? trace?.attempts.at(-1)?.done_reason]} /></Metric>
    {answer.error && <ErrorMetrics error={answer.error} />}
  </dl>
}

function searchStatus(status: string) {
  return Object.hasOwn(SEARCH_STATUS, status) ? SEARCH_STATUS[status as SearchStatus] : diagnosticLabel(status) ?? '—'
}

function engineList(engines?: string[]) {
  if (!engines) return '—'
  const labels = [...new Set(engines.map(diagnosticLabel).filter(Boolean))]
  return labels.join(', ') || (engines.length ? '—' : '없음')
}

interface SearchRow {
  kind: string
  used: boolean
  status: string
  queries: string[]
  count: number
  linked?: number
  failedEngines?: string[]
}

function SearchAudit({ rows }: { rows: SearchRow[] }) {
  return <div className="table-scroll">
    <table className="data-table">
      <thead><tr><th>검색</th><th>사용</th><th>실제 검색어</th><th>결과</th><th>검색 상태</th><th>실패한 검색 엔진</th></tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>
        <td>{row.kind}</td><td>{row.used ? '예' : '아니요'}</td>
        <td>{row.queries.map(redactSensitive).join(', ') || '—'}</td>
        <td>{row.count}건{row.linked !== undefined && <small>연결 {row.linked}건</small>}</td>
        <td>{searchStatus(row.status)}</td><td>{engineList(row.failedEngines)}</td>
      </tr>)}</tbody>
    </table>
  </div>
}

function ToolAudit({ tools }: { tools: ToolResults }) {
  const runs = tools.runs ?? []
  const errors = [
    { name: '날씨', codes: diagnosticCodes(tools.weather?.errors ?? []) },
    { name: '주변 업체', codes: diagnosticCodes(tools.nearby?.errors ?? []) },
    { name: '계산', codes: diagnosticCodes(tools.calculations?.map(entry => entry.error_code) ?? []) },
  ].filter(entry => entry.codes.length)
  if (!runs.length && !errors.length) return null
  return <section className="diagnostic-section">
    <h3>AI 도구 실행 기록</h3>
    {runs.length > 0 && <div className="table-scroll"><table className="data-table">
      <thead><tr><th>사용한 도구</th><th>실행 상태</th><th>실행 시간</th></tr></thead>
      <tbody>{runs.map((run, index) => {
        const name = diagnosticLabel(run.name)
        return <tr key={index}>
          <td>{name && Object.hasOwn(TOOL_NAMES, name) ? TOOL_NAMES[name] : name ?? '—'}{name && Object.hasOwn(TOOL_NAMES, name) && <small>{name}</small>}</td>
          <td><Codes values={[run.status]} /></td>
          <td>{Number.isFinite(run.elapsed_ms) && run.elapsed_ms >= 0 ? `${run.elapsed_ms.toLocaleString('ko-KR')}ms` : '—'}</td>
        </tr>
      })}</tbody>
    </table></div>}
    {errors.length > 0 && <dl className="metrics tool-errors">{errors.map(entry =>
      <Metric key={entry.name} label={`${entry.name} 오류 코드`}><Codes values={entry.codes} /></Metric>)}</dl>}
  </section>
}

function Details({ answer }: { answer: Answer }) {
  const trace = answer.analysis?.diagnostics
  const chat = answer.chat
  const tools = chat?.tools
  const searches: SearchRow[] = []
  if (answer.analysis) {
    for (const entry of answer.analysis.searches) searches.push({
      kind: '이미지', used: true, queries: [entry.query], count: entry.result_count,
      linked: entry.linked_count, status: entry.status,
    })
    if (!searches.length) searches.push({ kind: '이미지', used: false, queries: [], count: 0, status: '호출 없음' })
  }
  if (chat) searches.push(
    { kind: tools?.news ? '뉴스·웹' : '웹', used: chat.search_used, queries: chat.search_query ? [chat.search_query] : [],
      count: chat.sources.length, status: chat.search_status, failedEngines: tools?.news?.failed_engines },
    { kind: '이미지', used: chat.image_search_used, queries: chat.image_queries,
      count: chat.images.length, status: chat.image_search_status },
    { kind: '상품', used: chat.product_search_used, queries: chat.product_queries,
      count: chat.products.length, status: chat.product_search_status },
  )
  if (tools?.nearby) searches.push({
    kind: '주변 업체', used: tools.nearby.queries.length > 0 || tools.nearby.places.length > 0, queries: tools.nearby.queries,
    count: tools.nearby.places.length, status: tools.nearby.status,
  })

  return <>
    <Metrics answer={answer} />
    {tools && <ToolAudit tools={tools} />}
    {trace && trace.attempts.length > 0 && <section className="diagnostic-section">
      <h3>전문 분석 모델 호출</h3>
      <div className="table-scroll"><table className="data-table">
        <thead><tr><th>단계</th><th>시간</th><th>입력 / 출력</th><th>종료 사유</th><th>오류 코드</th></tr></thead>
        <tbody>{trace.attempts.map((attempt, index) => <tr key={index}>
          <td>{diagnosticLabel(attempt.stage) ?? '—'} #{attempt.attempt}<small>{attempt.num_ctx} ctx / {attempt.num_predict} predict</small></td>
          <td>{seconds(attempt.elapsed_seconds)}</td>
          <td>{attempt.input_tokens ?? '—'} / {attempt.output_tokens ?? '—'}</td>
          <td><Codes values={[attempt.done_reason]} /></td>
          <td><Codes values={[attempt.error_code]} /></td>
        </tr>)}</tbody>
      </table></div>
    </section>}
    {searches.length > 0 && <section className="diagnostic-section"><h3>검색 사용 기록</h3><SearchAudit rows={searches} /></section>}
  </>
}

function Compare({ turn }: { turn: Turn }) {
  const finished = turn.answers.filter(answer => answer.status !== 'running')
  const [left, setLeft] = useState(finished.at(-2)?.id)
  const [right, setRight] = useState(finished.at(-1)?.id)
  return <section className="diagnostic-section">
    <h3>같은 질문의 답변 비교</h3>
    <div className="compare-grid">
      {([['첫 번째 답변', left, setLeft], ['두 번째 답변', right, setRight]] as const).map(([label, id, setId]) => {
        const answer = finished.find(entry => entry.id === id)
        const text = answer && answerText(answer)
        return <article className="compare-card" key={label}>
          <label>{label}<select value={id} onChange={event => setId(event.target.value)}>
            {finished.map((entry, index) => <option value={entry.id} key={entry.id}>
              시도 {index + 1} · {RUN_STATUS[entry.status]}
            </option>)}
          </select></label>
          {answer && <Metrics answer={answer} />}
          {text && <div className="compare-answer"><AnswerMarkdown text={text} /></div>}
        </article>
      })}
    </div>
  </section>
}

export function DeveloperDialog({ connection, fault, checking, onCheck, turn, search, nearby, onClose }: {
  connection: Connection; fault?: ApiErrorDetail; checking: boolean; onCheck: () => void
  turn?: Turn; search?: SearchRun | null; nearby?: NearbyRun | null; onClose: () => void
}) {
  const answer = turn?.answers.at(-1)
  return <Dialog title="개발자 테스트" icon={<Terminal size={20} />} onClose={onClose} drawer>
    <div className="diagnostic-connection">
      <ConnectionStatus state={connection} />
      <button type="button" className="button secondary" onClick={onCheck} disabled={checking}>
        <RefreshCw size={15} className={checking ? 'spin' : undefined} /> 다시 확인
      </button>
    </div>
    {fault && <dl className="metrics tool-errors"><ErrorMetrics error={fault} /></dl>}
    {turn && answer && <section className="diagnostic-section">
      <h3>{turn.request.mode === 'analysis' ? '전문 A/S 분석' : '일반 AI 채팅'}</h3>
      <Details answer={answer} />
      {turn.answers.filter(entry => entry.status !== 'running').length > 1
        && <Compare key={`${turn.id}-${turn.answers.length}-${answer.status}`} turn={turn} />}
    </section>}
    {search && <section className="diagnostic-section">
      <h3>통합 검색</h3>
      <dl className="metrics">
        <Metric label="검색 종류">{{ web: '웹', images: '이미지', products: '상품' }[search.kind]}</Metric>
        <Metric label="브라우저 요청 시간">{seconds(search.elapsedSeconds)}</Metric>
        <Metric label="검색 상태">{search.result ? searchStatus(search.result.response.status) : search.error ? '오류' : '—'}</Metric>
        {search.result && <>
          <Metric label="실제 검색어">{redactSensitive(search.result.response.query)}</Metric>
          <Metric label="결과 개수">{search.result.response.results.length}건</Metric>
          <Metric label="실패한 검색 엔진">{engineList(search.result.response.failed_engines)}</Metric>
        </>}
        {search.error && <ErrorMetrics error={search.error} />}
      </dl>
    </section>}
    {nearby && <section className="diagnostic-section">
      <h3>전문 A/S 주변 업체 조회</h3>
      <dl className="metrics">
        <Metric label="브라우저 요청 시간">{seconds(nearby.elapsedSeconds)}</Metric>
        <Metric label="검색 상태">{searchStatus(nearby.status)}</Metric>
        {nearby.count !== undefined && <Metric label="결과 개수">{nearby.count}건</Metric>}
        {nearby.error && <ErrorMetrics error={nearby.error} />}
      </dl>
    </section>}
    {!answer && !search && !nearby && <p className="inline-notice">질문이나 검색을 실행하면 이곳에서 요청 정보를 확인할 수 있습니다.</p>}
  </Dialog>
}
