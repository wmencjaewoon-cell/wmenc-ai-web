import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { CoreError } from '../core/client'
import type { CoreClient } from '../core/client'
import { roles } from './types'
import type { Accepted, Membership, Role } from './types'

const errors: Record<string, string> = {
  threads_oauth_invalid: '인증이 만료되었습니다. 계정 연결을 다시 시작해 주세요.',
  threads_oauth_pending: '새 탭에서 승인을 마친 후 같은 관리자 계정으로 완료해 주세요.',
  threads_oauth_unconfigured: '서버의 Threads 로그인 설정을 확인해 주세요.',
  threads_access_denied: 'Threads 관리 권한을 확인해 주세요.',
  threads_publish_disabled: '서버에서 게시가 비활성화되어 있습니다.',
  threads_account_mismatch: '서버에 등록된 계정과 일치하지 않습니다.',
  threads_disabled: 'Threads 관리가 비활성화되어 있습니다.',
  threads_not_found: '해당 항목이 없거나 보관 기간이 끝났습니다.',
  threads_conflict: '이미 등록되었거나 변경된 항목입니다.',
  threads_revision_conflict: '초안이 변경되었습니다. 최신 버전을 확인해 주세요.',
  threads_approval_required: '최신 댓글을 먼저 승인해 주세요.',
  threads_already_analyzed: '이미 분석한 게시글입니다. 분석 결과를 확인해 주세요.',
  threads_publish_uncertain: '게시 여부를 확인 중입니다. 게시 이력에서 결과를 조회해 주세요.',
  threads_no_keywords: '활성 키워드를 등록해 주세요.',
  threads_disconnected: 'Threads 계정 연결을 확인해 주세요.',
  threads_retry_forbidden: '다시 실행할 수 없는 작업입니다.',
  threads_policy_rejected: '회사 표시와 댓글 내용이 게시 정책에 맞는지 확인해 주세요.',
  threads_reference: '연결된 항목을 확인해 주세요.',
  threads_daily_limit: '오늘의 한도에 도달했습니다. 한국 시간 자정에 초기화됩니다.',
  threads_queue_full: '대기 중인 작업이 많습니다. 잠시 후 다시 시도해 주세요.',
  threads_invalid_response: 'Threads 응답을 확인할 수 없습니다.',
  threads_analysis_invalid: 'AI 분석 결과를 확인할 수 없습니다.',
  threads_worker_disabled: '서버에서 작업 실행이 비활성화되어 있습니다.',
  threads_db_unavailable: 'Threads 저장소에 연결할 수 없습니다.',
  threads_db_scope: '서버의 계정 접근 설정을 확인해 주세요.',
  threads_token_invalid: '계정 연결을 다시 확인해 주세요.',
  threads_token_expired: '계정 인증이 만료되었습니다. 다시 연결해 주세요.',
  threads_refresh_early: '아직 인증을 갱신할 수 없습니다. 만료 시각을 확인해 주세요.',
  threads_token_write_failed: '서버에서 인증 정보를 저장하지 못했습니다.',
  threads_stopped: '자동화가 중지되어 작업이 취소되었습니다.',
  threads_permission_missing: 'Threads 앱 권한을 확인해 주세요.',
  threads_rate_limited: 'Threads 요청 한도에 도달했습니다.',
  threads_unavailable: 'Threads에 연결할 수 없습니다.',
  threads_timeout: 'Threads 응답 시간이 초과되었습니다.',
  chat_busy: 'AI가 다른 요청을 처리하고 있습니다.',
  invalid_input: '입력한 내용과 허용 범위를 확인해 주세요.',
  mode_changed: '모드가 변경되었습니다.',
  prompt_changed: 'AI 지침이 변경되었습니다.',
}

export function explain(code: string) {
  return Object.hasOwn(errors, code) ? errors[code] : code
}

export function failure(error: unknown) {
  if (error instanceof CoreError) {
    const { code, status } = error.detail
    if (Object.hasOwn(errors, code)) return errors[code]
    if (status === 429) return '요청이 많습니다. 잠시 후 다시 시도해 주세요.'
    if (status === 422) return errors.invalid_input
    if (status === 403) return errors.threads_access_denied
  }
  return '요청 결과를 확인할 수 없습니다. 연결 상태와 이력을 확인해 주세요.'
}

export function useMembership(core: CoreClient) {
  const [member, setMember] = useState<Membership>()
  const [revision, setRevision] = useState(0)
  const recheck = useCallback(() => setRevision(value => value + 1), [])
  useEffect(() => {
    let timer: number | undefined
    let active: AbortController | undefined
    async function check() {
      if (document.hidden) return
      window.clearTimeout(timer)
      active?.abort()
      const controller = new AbortController()
      active = controller
      try {
        const result = await core.threads<Membership>('me', controller.signal)
        if (controller.signal.aborted) return
        setMember(Object.hasOwn(roles, result.role) && typeof result.account_id === 'string'
          && /^\d+$/.test(result.account_id) ? result : undefined)
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof CoreError && error.retryAt) {
          timer = window.setTimeout(check, Math.max(1000, error.retryAt - Date.now()))
        } else {
          setMember(undefined)
        }
      }
    }
    void check()
    document.addEventListener('visibilitychange', check)
    return () => {
      active?.abort()
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [core, revision])
  return { member, recheck }
}

export interface Action {
  method?: 'POST' | 'PATCH' | 'DELETE'
  body?: object
  confirm?: string
  success?: string
}

export interface Management {
  role: Role
  admin: boolean
  reviewer: boolean
  busy: boolean
  revision: number
  read: CoreClient['threads']
  refresh: () => void
  change: <T = object>(path: string, options?: Action) => Promise<T | undefined>
  enqueue: (path: string, options?: Action) => Promise<Accepted | undefined>
  pending: (id: string) => boolean
  blocked: (draftId: string) => boolean
  report: (error: unknown) => void
}

export const ManagementContext = createContext<Management | null>(null)
export function useManagement() {
  const value = useContext(ManagementContext)
  if (!value) throw new Error('Threads provider missing')
  return value
}

type Resource<T> = { path: string; data?: T; error?: string }

export function useResource<T>(path: string, poll?: (data: T) => boolean): Partial<Resource<T>> {
  const { read, revision, report } = useManagement()
  const [result, setResult] = useState<Resource<T>>()
  useEffect(() => {
    if (!path) return
    let timer: number | undefined
    let current: AbortController | undefined
    let waiting = true
    async function load() {
      if (!waiting || document.hidden) return
      window.clearTimeout(timer)
      current?.abort()
      const controller = new AbortController()
      current = controller
      try {
        const data = await read<T>(path, controller.signal)
        if (controller.signal.aborted) return
        setResult({ data, path })
        waiting = Boolean(poll?.(data))
        if (waiting) timer = window.setTimeout(load, 10_000)
      } catch (error) {
        if (controller.signal.aborted) return
        report(error)
        setResult(previous => ({ path, error: failure(error), data: previous?.path === path ? previous.data : undefined }))
        const retry = error instanceof CoreError && error.retryAt
        waiting = Boolean(retry || (poll && !(error instanceof CoreError && [403, 404].includes(error.detail.status ?? 0))))
        if (waiting) timer = window.setTimeout(load, retry ? Math.max(1000, retry - Date.now()) : 10_000)
      }
    }
    function visibility() {
      if (document.hidden) {
        current?.abort()
        window.clearTimeout(timer)
      } else void load()
    }
    void load()
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.clearTimeout(timer)
      current?.abort()
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [path, read, revision, poll, report])
  return result?.path === path ? result : {}
}

export function timestamp(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return '—'
  return new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' })
}

export function threadsUrl(value: string | null, oauth = false) {
  if (!value) return
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !['threads.net', 'threads.com', 'www.threads.net', 'www.threads.com'].includes(url.hostname)) return
    if (oauth) return url.pathname === '/oauth/authorize' ? url.href : undefined
    return url.origin + url.pathname
  } catch {
    return
  }
}
