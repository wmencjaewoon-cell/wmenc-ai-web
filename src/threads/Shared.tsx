import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { threadsUrl, useManagement } from './state'
import type { Assessment } from './types'

export function ReadState({ data, error }: { data?: unknown; error?: string }) {
  const { refresh } = useManagement()
  if (error) return <div className="th-row error-text" role="alert">{error}
    <button className="button secondary" onClick={refresh}>다시 조회</button>
  </div>
  if (!data) return <p role="status">불러오는 중…</p>
  if (Array.isArray(data) && data.length === 0) return <p className="th-empty">등록된 항목이 없습니다.</p>
}

export function Pager({ offset, next, move }: { offset: number; next?: number | null; move: (offset: number) => void }) {
  if (!offset && !next) return
  return <div className="th-row th-pages">
    <button className="button secondary" disabled={!offset} onClick={() => move(Math.max(0, offset - 20))}><ChevronLeft size={14} />이전</button>
    <span>{Math.floor(offset / 20) + 1}페이지</span>
    <button className="button secondary" disabled={next == null || next > 100000} onClick={() => next != null && move(next)}>다음<ChevronRight size={14} /></button>
  </div>
}

export function Permalink({ value }: { value: string | null }) {
  const url = threadsUrl(value)
  return url && <a href={url} target="_blank" rel="noopener noreferrer" className="result-link">
    Threads에서 보기 <ArrowUpRight size={14} /></a>
}

export function AssessmentView({ value }: { value: Assessment }) {
  return <>
    <div><span className={`th-tag ${value.decision === 'review' ? 'th-caution' : ''}`}>
      {({ candidate: '댓글 후보', review: '검토 필요', skip: '제외' })[value.decision]}
    </span></div>
    <strong>{value.summary}</strong>
    <dl>
      <dt>판단 근거</dt><dd>{value.reason}</dd>
      {value.facts.length > 0 && <><dt>확인된 조건</dt><dd>{value.facts.join(' · ')}</dd></>}
      {value.missing_info.length > 0 && <><dt>추가 확인</dt><dd>{value.missing_info.join(' · ')}</dd></>}
    </dl>
  </>
}
