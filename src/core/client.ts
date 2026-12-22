import { createClient } from '@supabase/supabase-js'
import { redactSensitive, safeErrorDetail } from './errors'
import type {
  AnalysisRequest, AnalysisResult, ApiErrorDetail, ChatEvent, ChatMessage, ChatOptions, ChatResponse, ChatSearchLocation,
  ClarificationSelection, HomeChoice, NearbyResponse, NearbyResult, ProductSearchResponse, SearchImage, SearchKind, SearchResponse, SearchResult,
  Source, UserContext,
} from './types'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const supabase = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey, {
    auth: { detectSessionInUrl: false, storageKey: 'wm-ai-auth' },
  })
  : null

export const MAX_DESCRIPTION = 2000
export const MAX_SEARCH_QUERY = 160
const BASE = '/api/v1/web'

export class CoreError extends Error {
  detail: ApiErrorDetail
  retryAt?: number

  constructor(code: string, status?: number, validationCodes?: string[]) {
    const detail = safeErrorDetail({ code, status, validationCodes })
    super(detail.message)
    this.name = 'CoreError'
    this.detail = detail
  }
}

export function errorDetail(error: unknown): ApiErrorDetail {
  return error instanceof CoreError ? error.detail : safeErrorDetail({})
}

export function isAccessError(error: unknown) {
  return error instanceof CoreError && (
    error.detail.status === 401 || ['web_test_forbidden', 'web_test_disabled', 'account_access_denied', 'auth_user_not_allowed'].includes(error.detail.code)
  )
}

async function readJson(response: Response): Promise<unknown> {
  if (response.headers.get('content-type')?.includes('application/json')) {
    try {
      return await response.json()
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error
    }
  }
  return null
}

function fromResponse(response: Response, data: unknown): CoreError {
  if (data && typeof data === 'object') {
    if ('error' in data) {
      const detail = data.error as Partial<ApiErrorDetail> | null
      if (typeof detail?.code === 'string') return new CoreError(detail.code, response.status)
    }
    if ('detail' in data && Array.isArray(data.detail)) {
      const codes = data.detail.flatMap(item => typeof item?.type === 'string' ? [item.type] : [])
      return new CoreError('invalid_input', response.status, codes)
    }
    if (response.status === 404 && 'detail' in data && data.detail === 'Not Found') {
      return new CoreError('web_route_missing', response.status)
    }
  }
  return new CoreError(`http_${response.status}`, response.status)
}

function invalidResponse() {
  return new CoreError('invalid_response')
}

function isChatResponse(value: unknown): value is ChatResponse {
  return Boolean(value && typeof value === 'object' && 'answer' in value && typeof value.answer === 'string'
    && 'model' in value && typeof value.model === 'string'
    && 'sources' in value && Array.isArray(value.sources) && 'images' in value && Array.isArray(value.images)
    && 'image_groups' in value && Array.isArray(value.image_groups) && 'products' in value && Array.isArray(value.products)
    && 'product_groups' in value && Array.isArray(value.product_groups))
}

export function createCoreClient(
  userId: string, onAccessError: (error: CoreError) => void, onConnectionError: (error: CoreError) => void,
) {
  async function requireSession(signal?: AbortSignal | null) {
    const session = await supabase?.auth.getSession()
    const current = session?.data.session
    if (!current || current.user.id !== userId) {
      const error = new CoreError('auth_required', 401)
      if (!signal?.aborted) onAccessError(error)
      throw error
    }
    return current
  }

  async function request(path: string, init: RequestInit) {
    const current = await requireSession(init.signal)
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${current.access_token}`)
    try {
      return await fetch(BASE + path, {
        ...init, headers, cache: 'no-store', credentials: 'omit', redirect: 'error',
      })
    } catch (error) {
      if (init.signal?.aborted) throw error
      const unreachable = new CoreError('core_unreachable')
      onConnectionError(unreachable)
      throw unreachable
    }
  }

  function rejectResponse(response: Response, data: unknown, signal: AbortSignal): never {
    const error = fromResponse(response, data)
    if (!signal.aborted) {
      if (isAccessError(error)) onAccessError(error)
      else if (error.detail.code === 'web_route_missing' || (data === null && response.status >= 500)) onConnectionError(error)
    }
    throw error
  }

  async function json<Result>(path: string, signal: AbortSignal, body?: object): Promise<Result> {
    const response = await request(path, body === undefined
      ? { signal }
      : { signal, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await readJson(response)
    if (!response.ok) rejectResponse(response, data, signal)
    if (!data || typeof data !== 'object') throw invalidResponse()
    return data as Result
  }

  let retryAt = 0
  async function threads<T>(path: string, signal: AbortSignal, method = 'GET', body?: object): Promise<T> {
    if (retryAt > Date.now()) {
      const error = new CoreError('web_rate_limited', 429)
      error.retryAt = retryAt
      throw error
    }
    const response = await request('/threads/' + path, {
      signal, method,
      ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    })
    const data = await readJson(response)
    if (!response.ok) {
      if (response.status === 401) rejectResponse(response, data, signal)
      const error = fromResponse(response, data)
      if (response.status === 429) {
        const value = response.headers.get('Retry-After')
        const until = value && /^\d+$/.test(value) ? Date.now() + Number(value) * 1000 : Date.parse(value ?? '')
        retryAt = Math.max(retryAt, Number.isFinite(until) ? until : Date.now() + 10_000)
        error.retryAt = retryAt
      }
      throw error
    }
    if (!data || typeof data !== 'object' || (path === 'me' && response.status !== 200)) throw invalidResponse()
    return data as T
  }

  return {
    threads,
    async context(signal: AbortSignal) {
      const context = await json<UserContext>('/user/context', signal)
      if (context.user_id !== userId) throw invalidResponse()
      return context
    },

    async homes(signal: AbortSignal): Promise<HomeChoice[]> {
      const current = await requireSession(signal)
      const result = await supabase?.from('user_homes').select('id,name,is_default')
        .eq('user_id', current.user.id).order('is_default', { ascending: false }).order('created_at').abortSignal(signal)
      if (!result?.data || result.error) {
        throw new CoreError(result?.error?.code ?? 'home_list_unavailable')
      }
      return result.data.filter((home): home is HomeChoice =>
        typeof home.id === 'string' && typeof home.name === 'string' && typeof home.is_default === 'boolean')
    },

    async chat(
      messages: ChatMessage[], options: ChatOptions, selection: ClarificationSelection | undefined,
      context: { conversation_id: string; repair_context_token?: string },
      signal: AbortSignal, onDelta: (delta: string) => void, searchLocation?: ChatSearchLocation,
    ): Promise<ChatResponse> {
      const response = await request('/chat', {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
        body: JSON.stringify({ messages, stream: true, ...options, ...context, clarification_answer: selection, ...searchLocation }),
      })
      if (!response.ok) rejectResponse(response, await readJson(response), signal)
      if (response.headers.get('content-type')?.includes('application/json')) {
        const result = await readJson(response)
        if (isChatResponse(result)) return result
        throw invalidResponse()
      }
      if (!response.body || !response.headers.get('content-type')?.includes('application/x-ndjson')) {
        throw invalidResponse()
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let pending = ''
      function consume(line: string) {
        if (!line.trim()) return
        let event: ChatEvent
        try {
          event = JSON.parse(line) as ChatEvent
        } catch {
          throw invalidResponse()
        }
        if (event?.type === 'delta' && typeof event.content === 'string') onDelta(event.content)
        else if (event?.type === 'done' && isChatResponse(event)) return event
        else if (event?.type === 'error' && typeof event.error?.code === 'string') throw new CoreError(event.error.code)
        else throw invalidResponse()
      }
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          pending += value
          const lines = pending.split('\n')
          pending = lines.pop() ?? ''
          for (const line of lines) {
            const completion = consume(line)
            if (completion) return completion
          }
        }
        const completion = consume(pending)
        if (completion) return completion
        throw new CoreError('stream_interrupted')
      } finally {
        void reader.cancel().catch(() => {})
        reader.releaseLock()
      }
    },

    async analyze(payload: AnalysisRequest, files: File[], signal: AbortSignal): Promise<AnalysisResult> {
      let form: FormData | undefined
      if (files.length) {
        form = new FormData()
        form.append('payload', JSON.stringify(payload))
        for (const file of files) form.append('files', file)
      }
      const response = await request(files.length ? '/as/analyze-media' : '/as/analyze', {
        method: 'POST', signal,
        ...(form
          ? { body: form }
          : { body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json' } }),
      })
      const data = await readJson(response)
      if (data && typeof data === 'object' && 'status' in data && 'test_id' in data && 'diagnostics' in data) {
        if (response.ok || data.status === 'failed') {
          const result = data as AnalysisResult
          return { ...result, error: result.error ? safeErrorDetail({ code: result.error.code, status: response.status }) : null }
        }
      }
      if (!response.ok) rejectResponse(response, data, signal)
      throw invalidResponse()
    },

    async search(kind: SearchKind, query: string, signal: AbortSignal): Promise<SearchResult> {
      if (redactSensitive(query) !== query) throw new CoreError('web_search_blocked')
      const params = new URLSearchParams({ query })
      switch (kind) {
        case 'web':
          return { kind, response: await json<SearchResponse<Source>>(`/search/web?${params}`, signal) }
        case 'images':
          return { kind, response: await json<SearchResponse<SearchImage>>(`/search/images?${params}`, signal) }
        case 'products':
          return { kind, response: await json<ProductSearchResponse>(`/search/products?${params}`, signal) }
      }
    },

    searchNearby(query: string, radius: number, location: ChatSearchLocation | undefined, signal: AbortSignal) {
      return json<NearbyResult>('/search/nearby', signal, { query, radius_m: radius, ...location })
    },

    nearby(analysisId: string, homeId: string, signal: AbortSignal) {
      return json<NearbyResponse>('/as/nearby', signal, { analysis_id: analysisId, home_id: homeId })
    },
  }
}

export type CoreClient = ReturnType<typeof createCoreClient>
