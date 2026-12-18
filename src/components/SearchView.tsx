import { Globe2, Image, LoaderCircle, Search, ShoppingBag } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { errorDetail, MAX_SEARCH_QUERY } from '../core/client'
import type { CoreClient } from '../core/client'
import { redactSensitive, userErrorMessage } from '../core/errors'
import type { ApiErrorDetail, SearchKind, SearchResult } from '../core/types'
import { ImageCards, ProductCards, ProductReferenceLinks, SourceCards } from './ResultCards'
import { SEARCH_STATUS, uniqueProductDetails } from './presentation'

const TABS = [
  { kind: 'web', title: '웹', icon: Globe2 },
  { kind: 'images', title: '이미지', icon: Image },
  { kind: 'products', title: '상품', icon: ShoppingBag },
] as const

export interface SearchRequest {
  kind: SearchKind
  query?: string
}

export interface SearchRun {
  kind: SearchKind
  query: string
  elapsedSeconds: number
  result?: SearchResult
  error?: ApiErrorDetail
}

export function SearchView({ core, initial, onResult, onLogin }: {
  core?: CoreClient; initial: SearchRequest; onResult?: (run: SearchRun) => void; onLogin?: () => void
}) {
  const [kind, setKind] = useState(initial.kind)
  const [query, setQuery] = useState(initial.query ?? '')
  const [pending, setPending] = useState(Boolean(core && initial.query))
  const [run, setRun] = useState<SearchRun | null>(null)
  const active = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!core || !initial.query) return
    const controller = new AbortController()
    active.current = controller
    void lookup(core, initial.kind, initial.query, controller.signal).then(value => {
      if (!value || controller.signal.aborted) return
      setRun(value)
      setPending(false)
      onResult?.(value)
    })
    return () => {
      controller.abort()
      active.current?.abort()
    }
  }, [core, initial, onResult])

  useEffect(() => () => active.current?.abort(), [])

  function submit(nextKind: SearchKind) {
    active.current?.abort()
    setKind(nextKind)
    setRun(null)
    setPending(false)
    const term = query.trim()
    if (!term) return
    if (!core) {
      onLogin?.()
      return
    }
    const controller = new AbortController()
    active.current = controller
    setPending(true)
    void lookup(core, nextKind, term, controller.signal).then(value => {
      if (!value || controller.signal.aborted) return
      setRun(value)
      setPending(false)
      onResult?.(value)
    })
  }

  const result = run?.result
  const products = result?.kind === 'products' ? uniqueProductDetails(result.response.results) : []
  const count = result?.kind === 'products' ? products.length : result?.response.results.length ?? 0
  return <div className="content-scroll">
    <section className="search-view page-width">
      <div className="search-heading">
        <span className="welcome-card-icon blue"><Search size={22} /></span>
        <h2>통합 검색</h2>
        <p>공개 웹 자료와 참고 이미지, 공구·부품을 찾아보세요.</p>
      </div>
      <form className="search-form" onSubmit={event => { event.preventDefault(); submit(kind) }}>
        <Search size={20} />
        <input value={query} onChange={event => setQuery(event.target.value)} aria-label="공개 검색어"
          placeholder={kind === 'products' ? '공구 또는 부품 이름을 입력하세요' : '공개 검색어를 입력하세요'}
          maxLength={MAX_SEARCH_QUERY} required />
        <button type="submit" className="button primary" disabled={pending}>검색</button>
      </form>
      <div className="search-tabs" aria-label="검색 종류">
        {TABS.map(({ kind: tab, title, icon: Icon }) => <button key={tab} type="button"
          aria-pressed={kind === tab} onClick={() => { if (kind !== tab) submit(tab) }}>
          <Icon size={17} />{title}
        </button>)}
      </div>
      {pending && <p className="waiting" role="status"><LoaderCircle size={18} className="spin" />검색 중…</p>}
      {run?.error && <p className="inline-notice error-text" role="alert">{userErrorMessage(run.error, 'search')}</p>}
      {result && <>
        <div className="search-summary">
          <h3>“{redactSensitive(result.response.query)}”</h3>
          <span>{SEARCH_STATUS[result.response.status]} · {result.kind === 'products' ? `상세 상품 ${count}건` : `${count}건`}</span>
        </div>
        {result.response.status === 'partial' && <p className="section-note">일부 검색 결과를 불러오지 못했습니다.</p>}
        {result.response.results.length === 0 && !(result.kind === 'products' && result.response.merchant_search_links?.length) &&
          <p className="inline-notice">표시할 검색 결과가 없습니다.</p>}
        {result.kind === 'web' && <SourceCards sources={result.response.results} />}
        {result.kind === 'images' && <ImageCards images={result.response.results} />}
        {result.kind === 'products' && <>
          <ProductCards products={products} merchantLinks={result.response.merchant_search_links} />
          <ProductReferenceLinks products={products.length ? [] : result.response.results} details={products}
            merchantLinks={result.response.merchant_search_links} />
        </>}
      </>}
    </section>
  </div>
}

async function lookup(core: CoreClient, kind: SearchKind, query: string, signal: AbortSignal): Promise<SearchRun | undefined> {
  const started = performance.now()
  try {
    const result = await core.search(kind, query, signal)
    return { kind, query, result, elapsedSeconds: (performance.now() - started) / 1000 }
  } catch (error) {
    if (!signal.aborted) return { kind, query, error: errorDetail(error), elapsedSeconds: (performance.now() - started) / 1000 }
  }
}
