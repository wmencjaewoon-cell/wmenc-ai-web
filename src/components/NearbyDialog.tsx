import { ArrowUpRight, MapPin, Navigation, Phone } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { errorDetail } from '../core/client'
import type { CoreClient } from '../core/client'
import { redactSensitive, safeErrorDetail, userErrorMessage } from '../core/errors'
import type { ApiErrorDetail, NearbyPlace, NearbyResponse } from '../core/types'
import { safeUrl } from './presentation'
import { Dialog } from './Shell'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface NearbyRun {
  elapsedSeconds: number
  status: 'success' | 'partial' | 'no_results' | 'error'
  count?: number
  error?: ApiErrorDetail
}

export function NearbyDialog({ core, onClose, onRun }: {
  core: CoreClient; onClose: () => void; onRun: (run: NearbyRun) => void
}) {
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<NearbyResponse | null>(null)
  const [error, setError] = useState<ApiErrorDetail | null>(null)
  const [kind, setKind] = useState<NearbyPlace['kind']>('supplies')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (request.current) return
    const fields = new FormData(event.currentTarget)
    const analysis = String(fields.get('analysis')).trim()
    const home = String(fields.get('home')).trim()
    setResult(null)
    setError(null)
    if (!UUID.test(analysis) || !UUID.test(home)) {
      setError(safeErrorDetail({ code: 'invalid_id' }))
      return
    }
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    const started = performance.now()
    try {
      const response = await core.nearby(analysis, home, controller.signal)
      if (controller.signal.aborted) return
      setResult(response)
      const count = response.internal.length + response.external.length
      onRun({ status: response.warning ? 'partial' : count ? 'success' : 'no_results', count, elapsedSeconds: (performance.now() - started) / 1000 })
      if (![...response.internal, ...response.external].some(place => place.kind === 'supplies')) setKind('service')
    } catch (error) {
      if (!controller.signal.aborted) {
        const detail = errorDetail(error)
        setError(detail)
        onRun({ status: 'error', error: detail, elapsedSeconds: (performance.now() - started) / 1000 })
      }
    } finally {
      request.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  const internal = result?.internal.filter(place => place.kind === kind) ?? []
  const external = result?.external.filter(place => place.kind === kind) ?? []
  return <Dialog title="주변 구매처·수리업체" icon={<MapPin size={19} />} onClose={onClose} drawer>
    <p className="dialog-intro">본인의 완료된 Market 분석 ID와 해당 분석에 사용한 집 ID로 조회합니다.</p>
    <form className="field-form" onSubmit={search}>
      <label>Market 분석 ID<input name="analysis" required placeholder="완료된 분석의 UUID" spellCheck={false} autoComplete="off" /></label>
      <label>집 ID<input name="home" required placeholder="분석에 연결된 집의 UUID" spellCheck={false} autoComplete="off" /></label>
      <button type="submit" className="button primary" disabled={pending}><Navigation size={16} />{pending ? '조회 중…' : '주변 업체 조회'}</button>
    </form>
    {error && <p role="alert" className="inline-notice error-text">{userErrorMessage(error, 'nearby')}</p>}
    {result && <section className="nearby-results">
      {result.warning && <p className="inline-notice">{redactSensitive(result.warning)}</p>}
      <div className="search-tabs" aria-label="업체 유형">
        <button type="button" aria-pressed={kind === 'supplies'} onClick={() => setKind('supplies')}>주변 구매처</button>
        <button type="button" aria-pressed={kind === 'service'} onClick={() => setKind('service')}>주변 수리업체</button>
      </div>
      {internal.length > 0 && <Places title="Market 업체" places={internal} />}
      {external.length > 0 && <Places title="외부 검색" places={external} />}
      {!internal.length && !external.length && <p className="inline-notice">이 유형의 주변 검색 결과가 없습니다.</p>}
    </section>}
  </Dialog>
}

function Places({ title, places }: { title: string; places: NearbyPlace[] }) {
  return <section className="report-section">
    <h3>{title}</h3>
    <div className="place-list">{places.map((place, index) => {
      const url = safeUrl(place.place_url)
      return <article className="result-card" key={place.id ?? index}>
        <span className="result-meta"><MapPin size={14} />{place.category} · {place.distance_m.toLocaleString('ko-KR')}m</span>
        <h4>{url ? <a className="result-link" href={url} target="_blank" rel="noreferrer noopener">{place.name} <ArrowUpRight size={14} /></a> : place.name}</h4>
        <p>{place.address}</p>
        {place.intro && <p>{place.intro}</p>}
        {place.phone && <p className="result-meta"><Phone size={14} />{place.phone}</p>}
        {place.matched_items.length > 0 && <p>일치 품목 · {place.matched_items.join(', ')}</p>}
        {place.matched_queries.length > 0 && <p>일치 검색어 · {place.matched_queries.join(', ')}</p>}
      </article>
    })}</div>
  </section>
}
