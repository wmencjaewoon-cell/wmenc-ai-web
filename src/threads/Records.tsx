import { useState } from 'react'
import { Search, Send } from 'lucide-react'
import { AssessmentView, Pager, Permalink, ReadState } from './Shared'
import { explain, timestamp, useManagement, useResource } from './state'
import type { Analysis, Automation, Collections, Draft, Job, Page, Post, Publication } from './types'

type List = Exclude<keyof Collections, 'prompts'>
type Detail = Exclude<List, 'runs' | 'logs'>
type RecordItem = { [K in List]: { type: K; value: Collections[K] } }[List]
const stages = {
  unreviewed: '검토 대기', approved: '승인됨', rejected: '거절됨', superseded: '이전 버전', queued: '대기 중',
  published: '게시 완료', uncertain: '게시 확인 필요', reserved: '예약됨', creating: '생성 중', publishing: '게시 중',
  failed: '실패', running: '실행 중', completed: '완료', cancelled: '취소됨',
}
const jobNames = { search: '검색', analyze: '분석', regenerate: '댓글 재생성', publish: '게시' }

function polling(page: Page<Collections[List]>) {
  return page.items.some(item => 'status' in item && ['queued', 'running', 'reserved', 'creating', 'publishing'].includes(item.status))
}

function Status({ status }: { status: keyof typeof stages }) {
  return <span className={`th-tag ${status === 'failed' || status === 'uncertain' ? 'th-caution' : ''}`}>{stages[status]}</span>
}

export function JobStatus({ job }: { job: Job }) {
  return <span className="th-row">{jobNames[job.kind]} {job.keyword} <Status status={job.status} /></span>
}

function PostView({ post }: { post: Post }) {
  return <>
    <div className="th-row th-between"><strong>@{post.author}</strong><Permalink value={post.permalink} /></div>
    <p>{post.body || '원문이 비어 있습니다.'}</p>
    <small>{post.keywords.join(' · ')} {post.posted_at && ' · ' + timestamp(post.posted_at)}</small>
  </>
}

function LinkedContext({ postId, analysisId }: { postId: string; analysisId?: string }) {
  const post = useResource<Post>('posts/' + postId)
  const analysis = useResource<Analysis>(analysisId ? 'analyses/' + analysisId : '')
  return <div className="th-inset th-stack">
    <ReadState {...post} />
    {post.data && <PostView post={post.data} />}
    {analysisId && <ReadState {...analysis} />}
    {analysis.data && <AssessmentView value={analysis.data} />}
  </div>
}

function PostAnalysis({ post }: { post: Post }) {
  const { reviewer, pending, enqueue } = useManagement()
  const [offset, setOffset] = useState(0)
  const { data, error } = useResource<Page<Analysis>>('analyses?limit=100&offset=' + offset)
  const analysis = data?.items.find(item => item.post_id === post.id)
  const next = data?.next_offset
  return <>
    <small>원문 ID {post.remote_id} · 보관 기한 {timestamp(post.retention_until)}</small>
    <ReadState data={data} error={error} />
    {analysis ? <AssessmentView value={analysis} />
      : data && next != null ? <button className="button secondary" disabled={next > 100000}
        onClick={() => setOffset(next)}>이전 분석 기록에서 계속 찾기</button>
        : data && !error && <div className="th-row">
          <span>분석 기록 없음</span>
          {reviewer && post.body && <button className="button primary" disabled={pending(post.id)}
            onClick={() => enqueue(`posts/${post.id}/analyze`)}>AI 분석 요청</button>}
        </div>}
  </>
}

function DraftActions({ draft, publishEnabled, onSave }: { draft: Draft; publishEnabled: boolean; onSave: (draft: Draft) => void }) {
  const { reviewer, admin, change, enqueue, pending, blocked } = useManagement()
  const [body, setBody] = useState(draft.body)
  const dirty = body !== draft.body
  const length = [...body.trim()].length
  const valid = length >= 10 && length <= 500
  const path = 'drafts/' + draft.id
  const editable = reviewer && ['approved', 'unreviewed'].includes(draft.status)
  if (!editable) return <>
    <p>{draft.body || '빈 초안'}</p>
    {draft.status === 'uncertain' && <p className="danger-text">게시 이력에서 결과를 먼저 확인하세요.</p>}
  </>
  return <fieldset className="th-stack" disabled={pending(draft.id)}>
    <label>댓글 내용<textarea rows={4} value={body} onChange={event => setBody(event.target.value)}
      placeholder="우명건축을 포함해 댓글을 작성하세요." /></label>
    <small>{length} / 500자 · 10자 이상 · 수정 또는 재생성하면 다시 승인해야 합니다.</small>
    <div className="th-row">
      <button className="button secondary" disabled={!dirty || !valid} onClick={async () => {
        const saved = await change<Draft>(path, {
          method: 'PATCH', body: { body: body.trim() }, success: '새 버전으로 저장했습니다. 최신 댓글을 확인하고 승인하세요.',
        })
        if (saved) onSave(saved)
      }}>수정 저장</button>
      {dirty && <button className="button secondary" onClick={() => setBody(draft.body)}>수정 취소</button>}
      <button className="button secondary" disabled={dirty} onClick={() => enqueue(path + '/regenerate', {
        confirm: '기존 승인을 취소하고 AI로 댓글을 다시 생성할까요?',
      })}>재생성</button>
      <button className="button secondary danger-text" disabled={dirty} onClick={() => change(path + '/reject', {
        confirm: '이 댓글을 거절할까요?', success: '댓글을 거절했습니다.',
      })}>거절</button>
      {draft.status === 'unreviewed' && <button className="button primary" disabled={dirty || !valid}
        onClick={() => change(path + '/approve', { success: '댓글을 승인했습니다.' })}>승인</button>}
      {admin && draft.status === 'approved' && <button className="button primary"
        disabled={dirty || !valid || !publishEnabled || blocked(draft.id)}
        onClick={() => enqueue(path + '/publish', {
          confirm: `다음 댓글을 실제 Threads에 게시할까요?\n\n${draft.body}`,
        })}><Send size={14} />댓글 게시</button>}
      {admin && draft.status === 'approved' && !publishEnabled && <small>서버의 게시 및 작업 허용 상태를 확인하세요.</small>}
    </div>
  </fieldset>
}

function Recover({ item }: { item: Job | Publication }) {
  const { admin, change, enqueue, pending } = useManagement()
  const [result, setResult] = useState('')
  const canRetry = 'kind' in item && item.kind !== 'publish' && item.status === 'failed'
  const uncertain = item.status === 'uncertain' && (!('kind' in item) || item.kind === 'publish')
  async function reconcile() {
    const response = await change<{ status: 'published' | 'error' | 'expired' }>(`jobs/${item.id}/reconcile`)
    if (response) setResult({ published: '게시가 확인되었습니다.', error: '게시 결과 확인에 실패했습니다.', expired: '게시 요청이 만료되었습니다.' }[response.status])
  }
  return <>
    {item.error_code && <p className="danger-text">{explain(item.error_code)}
      {explain(item.error_code) !== item.error_code && ' · ' + item.error_code}</p>}
    {admin && canRetry && <div><button className="button secondary" disabled={pending(item.id)}
      onClick={() => enqueue(`jobs/${item.id}/retry`)}>작업 재시도</button></div>}
    {admin && uncertain && <div><button className="button secondary" onClick={reconcile}>게시 결과 확인</button></div>}
    {result && <p role="status">{result}</p>}
  </>
}

interface CardProps {
  item: RecordItem
  publishEnabled: boolean
  onSave: (draft: Draft) => void
}

function Content({ item, expanded, publishEnabled, onSave }: CardProps & { expanded: boolean }) {
  switch (item.type) {
    case 'posts':
      return <><PostView post={item.value} />{expanded && <PostAnalysis post={item.value} />}</>
    case 'analyses': {
      const analysis = item.value
      return <>
        <AssessmentView value={analysis} />
        {expanded && <>
          <small>{analysis.model} · 지침 {analysis.prompt_version} · 입력 {analysis.input_tokens ?? '—'} / 출력 {analysis.output_tokens ?? '—'} 토큰 · {analysis.elapsed_ms ?? '—'}ms</small>
          <LinkedContext postId={analysis.post_id} />
        </>}
      </>
    }
    case 'drafts': {
      const draft = item.value
      return <>
        <div className="th-row"><Status status={draft.status} /><small>버전 {draft.revision}
          {draft.approved_at && ' · 승인 ' + timestamp(draft.approved_at)}</small></div>
        {expanded && <>
          <LinkedContext postId={draft.post_id} analysisId={draft.analysis_id} />
          {draft.approved_by && <small>승인자 {draft.approved_by}</small>}
        </>}
        <DraftActions key={draft.id + draft.status} draft={draft} publishEnabled={publishEnabled} onSave={onSave} />
      </>
    }
    case 'publications': {
      const publication = item.value
      return <>
        <div className="th-row"><Status status={publication.status} />{timestamp(publication.published_at)} <Permalink value={publication.permalink} /></div>
        <Recover item={publication} />
        {expanded && <>
          <dl><dt>컨테이너 ID</dt><dd>{publication.container_id ?? '—'}</dd><dt>댓글 ID</dt><dd>{publication.reply_id ?? '—'}</dd></dl>
          <PublishedDraft id={publication.draft_id} />
          <LinkedContext postId={publication.post_id} />
        </>}
      </>
    }
    case 'jobs': {
      const job = item.value
      return <>
        <JobStatus job={job} />
        <small>시도 {job.attempts}회 · 실행 예정 {timestamp(job.due_at)} · 종료 {timestamp(job.finished_at)}</small>
        <Recover item={job} />
        {expanded && <>
          <dl><dt>요청자</dt><dd>{job.actor ?? '—'}</dd><dt>설정 세대</dt><dd>{job.generation ?? '—'}</dd></dl>
          {job.draft_id && <PublishedDraft id={job.draft_id} />}
          {job.post_id && <LinkedContext postId={job.post_id} />}
        </>}
      </>
    }
    case 'runs': {
      const run = item.value
      return <><strong>{run.keyword}</strong><p>검색 {run.found}건 · 신규 {run.inserted}건 · 대기열 접수 {run.queued}건</p></>
    }
    case 'logs': {
      const log = item.value
      return <><strong>{log.event}</strong><dl>
        <dt>실행자</dt><dd>{log.actor ?? '—'}</dd><dt>대상</dt><dd>{log.target ?? '—'}</dd>
        {log.code && <><dt>코드</dt><dd>{log.code}</dd></>}
      </dl></>
    }
  }
}

function PublishedDraft({ id }: { id: string }) {
  const draft = useResource<Draft>('drafts/' + id)
  return <><ReadState {...draft} />{draft.data && <p>댓글 · {draft.data.body || '내용 없음'}</p>}</>
}

function Card({ item, publishEnabled, onSave }: CardProps) {
  const [expanded, setExpanded] = useState(false)
  const canExpand = item.type !== 'runs' && item.type !== 'logs'
  const detail = useResource<Collections[Detail]>(expanded ? `${item.type}/${item.value.id}` : '')
  const current = detail.data ? { type: item.type, value: detail.data } as RecordItem : item
  return <article className="th-panel th-stack">
    <div className="th-row th-between">
      <small>{timestamp(item.value.created_at)}</small>
      {canExpand && <button className="text-button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
        {expanded ? '접기' : item.type === 'posts' ? '분석 확인' : '상세 보기'}</button>}
    </div>
    {expanded && <><small>ID {item.value.id}</small><ReadState {...detail} /></>}
    <Content item={current} expanded={expanded && Boolean(detail.data)} publishEnabled={publishEnabled} onSave={onSave} />
  </article>
}

function SearchForm({ reset }: { reset: () => void }) {
  const { enqueue, pending } = useManagement()
  return <form className="th-row" onSubmit={async event => {
    event.preventDefault()
    const keyword = String(new FormData(event.currentTarget).get('keyword')).trim()
    if (keyword && await enqueue('search', { body: { keyword } })) reset()
  }}>
    <input className="th-grow" name="keyword" aria-label="게시글 검색어" placeholder="Threads 게시글 검색어" maxLength={80} required pattern=".*\S.*" />
    <button className="button primary" disabled={pending('search')}><Search size={15} />게시글 검색</button>
  </form>
}

export function Records({ collection }: { collection: List }) {
  const { admin } = useManagement()
  const [offset, setOffset] = useState(0)
  const [edited, setEdited] = useState<Draft>()
  const automation = useResource<Automation>(admin && collection === 'drafts' ? 'automation/status' : '')
  const { data, error } = useResource<Page<Collections[List]>>(`${collection}?limit=20&offset=${offset}`, polling)
  const publishEnabled = Boolean(automation.data?.publish_enabled && automation.data.worker_enabled && !automation.error)
  function saved(draft: Draft) {
    setEdited(draft)
    setOffset(0)
  }
  const rows = data?.items ?? []
  const waitingForRevision = edited && offset === 0 && !rows.some(row =>
    'revision' in row && row.post_id === edited.post_id && row.revision >= edited.revision)
  return <>
    {admin && collection === 'posts' && <SearchForm reset={() => setOffset(0)} />}
    {automation.error && <p className="error-text">{automation.error}</p>}
    <ReadState data={data?.items} error={error} />
    {waitingForRevision && <Card key={edited.id} item={{ type: 'drafts', value: edited }} publishEnabled={publishEnabled} onSave={saved} />}
    {rows.map(value => {
      if (waitingForRevision && 'revision' in value && value.post_id === edited.post_id && value.status !== 'superseded') return null
      const key = 'status' in value ? value.id + value.status : value.id
      return <Card key={key} item={{ type: collection, value } as RecordItem} publishEnabled={publishEnabled} onSave={saved} />
    })}
    <Pager offset={offset} next={data?.next_offset} move={setOffset} />
  </>
}
