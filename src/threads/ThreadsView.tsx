import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, ChartNoAxesCombined, CircleAlert, RefreshCw, X } from 'lucide-react'
import { CoreError } from '../core/client'
import type { CoreClient } from '../core/client'
import { ManagementContext, failure, useManagement, useResource } from './state'
import type { Action, Management } from './state'
import { roles } from './types'
import type { Accepted, Dashboard, Job, Membership } from './types'
import { AccountPanel, AutomationPanel, KeywordPanel, PromptPanel } from './Settings'
import { Records, JobStatus } from './Records'
import './threads.css'

const tabs = {
  dashboard: '대시보드', posts: '게시글', analyses: 'AI 분석', drafts: '댓글 검토',
  publications: '게시 이력', jobs: '작업·오류', runs: '검색 이력', logs: '활동 로그',
  keywords: '키워드', automation: '자동화', prompts: 'AI 설정', account: '계정',
}
type Tab = keyof typeof tabs
interface Watched extends Accepted { source: string }

function inProgress(job: Job) {
  return job.status === 'queued' || job.status === 'running'
}

function WatchJob({ item, finish, open }: { item: Watched; finish: (job: Job) => void; open: () => void }) {
  const { data, error } = useResource<Job>('jobs/' + item.job_id, inProgress)
  useEffect(() => {
    if (data && !inProgress(data)) finish(data)
  }, [data, finish])
  return <button className="th-notice" onClick={open}>
    {error ?? (data ? <JobStatus job={data} /> : '작업 접수 완료')} <ArrowRight size={14} />
  </button>
}

export default function ThreadsView({ member, core, recheck }: {
  member: Membership; core: CoreClient; recheck: () => void
}) {
  const [tab, setTab] = useState<Tab>('dashboard')
  const [revision, setRevision] = useState(0)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [jobs, setJobs] = useState<Watched[]>([])
  const [blockedDrafts, setBlockedDrafts] = useState<string[]>([])
  const lock = useRef<AbortController | null>(null)
  const container = useRef<HTMLDivElement>(null)
  const refresh = useCallback(() => setRevision(value => value + 1), [])
  const report = useCallback((error: unknown) => {
    if (error instanceof CoreError && ['threads_access_denied', 'threads_disabled'].includes(error.detail.code)) recheck()
  }, [recheck])
  useEffect(() => () => lock.current?.abort(), [])

  function navigate(next: Tab) {
    setTab(next)
    setError('')
    setNotice('')
    container.current?.scrollTo(0, 0)
  }

  const change: Management['change'] = async <T,>(path: string, options: Action = {}) => {
    if (lock.current || (options.confirm && !window.confirm(options.confirm))) return
    const controller = new AbortController()
    lock.current = controller
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const data = await core.threads<T>(path, controller.signal, options.method ?? 'POST', options.body)
      if (controller.signal.aborted) return
      if (options.success) setNotice(options.success)
      refresh()
      return data
    } catch (err) {
      if (controller.signal.aborted) return
      report(err)
      if (path.endsWith('/publish') && (!(err instanceof CoreError) || !err.detail.status ||
        err.detail.status >= 500 || err.detail.code === 'threads_publish_uncertain')) {
        setBlockedDrafts(ids => [...ids, path.split('/')[1]])
        setError(failure(err) + ' 다시 게시하기 전에 작업과 게시 이력을 확인하세요.')
      } else setError(failure(err))
      if (!(err instanceof CoreError && err.retryAt)) refresh()
    } finally {
      lock.current = null
      setBusy(false)
    }
  }

  const enqueue: Management['enqueue'] = async (path, options) => {
    const result = await change<Accepted>(path, options)
    if (result?.job_id) setJobs(items => [...items, { ...result, source: path }])
    return result
  }

  const finish = useCallback((job: Job) => {
    setJobs(items => items.filter(item => item.job_id !== job.id))
    const name = { search: '검색', analyze: '분석', regenerate: '댓글 재생성', publish: '게시' }[job.kind]
    if (job.status === 'completed') setNotice(name + ' 작업을 완료했습니다.')
    else if (job.status === 'cancelled') setNotice(name + ' 작업이 취소되었습니다.')
    else setError(name + (job.status === 'uncertain' ? ' 결과가 불확실합니다.' : ' 작업에 실패했습니다.') +
      ' 작업·오류에서 확인해 주세요.' + (job.error_code ? ' · ' + job.error_code : ''))
    refresh()
  }, [refresh])

  const role = member.role
  const management: Management = {
    role, reviewer: role !== 'viewer', admin: role === 'owner' || role === 'admin',
    read: core.threads, revision, busy, refresh, report, change, enqueue,
    pending: id => jobs.some(item => item.source.split('/').includes(id)),
    blocked: id => blockedDrafts.includes(id),
  }
  return <ManagementContext.Provider value={management}>
    <div className="content-scroll" ref={container}>
      <div className="th-wrap th-ui">
        <div className="th-head">
          <nav aria-label="Threads 관리 메뉴">
            {(Object.keys(tabs) as Tab[]).map(key => <button key={key} aria-current={key === tab ? 'page' : undefined}
              onClick={() => navigate(key)}>{tabs[key]}</button>)}
          </nav>
          <div className="th-row th-between">
            <h2>{tabs[tab]}</h2>
            <div className="th-row"><span className="th-tag">{roles[role]}</span>
              <button className="icon-button" aria-label="Threads 새로고침" disabled={busy}
                onClick={() => { recheck(); refresh(); setError('') }}><RefreshCw size={16} /></button>
            </div>
          </div>
          {jobs.map(item => <WatchJob key={item.job_id} item={item} finish={finish} open={() => navigate('jobs')} />)}
          {(busy || error || notice) && <div className={`th-notice ${error ? 'th-error' : ''}`} role={error ? 'alert' : 'status'}>
            {error && <CircleAlert size={16} />}{busy ? '처리 중…' : error || notice}
            {!busy && <button className="icon-button" aria-label="알림 닫기" onClick={() => { setError(''); setNotice('') }}><X size={14} /></button>}
          </div>}
        </div>
        <fieldset disabled={busy} className="th-stack" key={tab}>
          {tab === 'dashboard' ? <Overview navigate={navigate} />
            : tab === 'account' ? <AccountPanel />
            : tab === 'automation' ? <AutomationPanel />
            : tab === 'keywords' ? <KeywordPanel />
            : tab === 'prompts' ? <PromptPanel />
            : <Records collection={tab} />}
        </fieldset>
      </div>
    </div>
  </ManagementContext.Provider>
}

const metrics = [
  ['searched', '검색 결과', 'runs'], ['discovered', '신규 게시글', 'posts'], ['analyzed', 'AI 분석', 'analyses'],
  ['candidates', '댓글 후보', 'analyses'], ['published', '게시 완료', 'publications'], ['failed', '실패', 'jobs'],
  ['review_pending', '검토 대기', 'drafts'], ['pending', '작업 대기·진행', 'jobs'], ['uncertain', '게시 확인 필요', 'publications'],
] as const

function pendingStats(data: Dashboard) {
  return data.statistics.pending > 0
}

function Overview({ navigate }: { navigate: (tab: Tab) => void }) {
  const [days, setDays] = useState(1)
  const { data, error } = useResource<Dashboard>(days === 1 ? 'dashboard' : 'statistics?days=' + days, pendingStats)
  const { refresh } = useManagement()
  return <>
    <div className="th-row th-between">
      <h3><ChartNoAxesCombined size={18} /> {days === 1 ? '오늘' : `최근 ${days}일`} 통계</h3>
      <form className="th-row" onSubmit={event => {
        event.preventDefault()
        const value = Number(new FormData(event.currentTarget).get('days'))
        if (value === days) refresh()
        else setDays(value)
      }}>
        <input type="number" aria-label="통계 일수" name="days" required min="1" max="365" defaultValue="1" />일
        <button className="button secondary">조회</button>
      </form>
    </div>
    {error && <p className="error-text" role="alert">{error}</p>}
    {data ? <>
      <div className="th-grid th-metrics">{metrics.map(([key, label, target], index) =>
        <button key={key} className={`th-panel ${index >= 6 ? 'th-live' : ''}`} onClick={() => navigate(target)}>
          <span>{label}{index >= 6 && ' · 현재'}</span>
          <strong>{data.statistics[key].toLocaleString('ko-KR')}</strong><ArrowRight size={14} />
        </button>)}</div>
      <section className="th-panel th-stack">
        <div className="th-row th-between">
          <h3>오늘 사용량</h3><small>한국 시간 자정 초기화</small>
        </div>
        {([['분석', data.usage_today.analyses, data.settings.daily_analysis_limit],
          ['게시', data.usage_today.publications, data.settings.daily_publish_limit]] as const).map(([label, used, limit]) =>
          <div className="th-usage" key={label}><span>{label}</span>
            {limit != null && <progress value={Math.min(used, limit)} max={limit || 1} />}
            <strong>{used}{limit != null && ' / ' + limit}회</strong></div>)}
      </section>
      <div className="th-row th-between">
        <button className="button secondary" onClick={() => navigate('account')}>
          {data.account.username && '@' + data.account.username + ' · '}
          {({ connected: '연결됨', disconnected: '연결 해제', expiring: '만료 예정', expired: '만료됨', permission_missing: '권한 부족' })[data.account.connection_status]}
          <ArrowRight size={14} /></button>
        <button className="button secondary" onClick={() => navigate('automation')}>
          {data.settings.mode === 'auto' ? '완전자동' : '반자동'} · {data.settings.automation_enabled ? '작동 중' : '정지'} <ArrowRight size={14} />
        </button>
      </div>
    </> : !error && <p>통계를 불러오는 중…</p>}
  </>
}
