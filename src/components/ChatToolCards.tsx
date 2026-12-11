import { ArrowUpRight, MapPin, Phone } from 'lucide-react'
import type { ReactNode } from 'react'
import { redactSensitive } from '../core/errors'
import type { CalculationResult, ChatResult, NearbyResult, NewsResult, SearchStatus } from '../core/types'
import { NearbyMap } from './NearbyMap'
import { WeatherCard } from './WeatherCard'
import { SEARCH_STATUS, safeUrl, timeLabel } from './presentation'

function ToolSection({ title, status, children }: { title: string; status?: string; children: ReactNode }) {
  return <section className="report-section chat-tool">
    <div className="tool-heading"><h3>{title}</h3>{status && <span className="tool-status">{status}</span>}</div>
    {children}
  </section>
}

function SearchFailure({ status, fallback }: { status: SearchStatus; fallback?: string }) {
  const labels: Partial<Record<SearchStatus, string>> = {
    skipped: '웹 검색 결과가 없습니다.', disabled: '현재 웹 검색을 이용할 수 없습니다.',
    blocked: '공개 검색에 사용할 수 없는 요청입니다.', no_query: '사용할 수 있는 검색어를 만들지 못했습니다.',
    no_results: '시점이 확인된 검색 결과가 없습니다.', timeout: '검색 서버 응답 시간이 초과됐습니다.',
    unavailable: '검색 서버에 연결하지 못했습니다.', error: '검색을 완료하지 못했습니다.',
  }
  const message = labels[status] ?? fallback
  return message ? <p className="section-note">{message}</p> : null
}

const NEWS_CATEGORIES: Record<string, string> = {
  general: '일반', construction: '건축·건설', construction_materials: '건축 자재', construction_policy: '건축 정책',
  interior: '인테리어', real_estate: '부동산', economy: '경제', politics: '정치', international: '국제',
  science: '과학·기술', society: '사회', culture: '문화',
}

const NEWS_EVIDENCE = {
  public_article: '공개 본문', publisher_metadata: '발행처 공개 요약',
  publisher_feed: '공식 RSS 요약', search_excerpt: '검색 발췌',
}

function NewsCards({ news, searchStatus, summaries, hasDisplayText }: {
  news: NewsResult; searchStatus: SearchStatus; summaries?: ReadonlyMap<number, string>; hasDisplayText: boolean
}) {
  const label = news.status === 'latest_available' ? '최근 확인 자료'
    : news.status === 'requested_date' ? news.requested_date ?? undefined : undefined
  return <ToolSection title="뉴스" status={label}>
    {!hasDisplayText && news.status === 'latest_available' && news.requested_date && <p className="section-note">
      {news.requested_date}의 기사를 확인하지 못해 게시 날짜가 확인된 최근 자료를 표시합니다.
    </p>}
    {!hasDisplayText && news.articles.length === 0 && <SearchFailure status={searchStatus} fallback="발행 시점을 확인할 수 있는 뉴스가 없습니다." />}
    {news.articles.length > 0 && searchStatus === 'partial' && <p className="section-note">일부 검색 결과를 불러오지 못했습니다.</p>}
    <div className="result-grid news-grid">
      {news.articles.map((article, index) => {
        const href = safeUrl(article.url)
        const publishedAt = article.published_at || article.publication_date
        const category = article.category && (Object.hasOwn(NEWS_CATEGORIES, article.category)
          ? NEWS_CATEGORIES[article.category] : redactSensitive(article.category))
        const answerSummary = summaries?.get(index)
        const summary = answerSummary ?? article.summary
        return <article className="result-card source-card news-card" key={`${article.url}-${article.source_id ?? index}`}>
          <div className="result-meta">
            <span>{redactSensitive(article.publisher)}</span>
            {category && <span className="pill">{category}</span>}
            {article.source_id != null && <span className="source-number">[{article.source_id}]</span>}
          </div>
          <h4>{redactSensitive(article.title)}</h4>
          {summary && summary.trim() !== article.title.trim() && <p>
            {answerSummary && <strong>답변 요약 · </strong>}{redactSensitive(summary)}
          </p>}
          <div className="news-dates">
            {publishedAt && <small>발행 <time dateTime={publishedAt}>{redactSensitive(timeLabel(publishedAt))}</time></small>}
            {!publishedAt && article.edition_date && <small>판본 {article.edition_date}</small>}
            {article.event_date && <small>행사·발생일 {article.event_date}</small>}
            {article.evidence_basis && <small>{NEWS_EVIDENCE[article.evidence_basis]}</small>}
          </div>
          {href && <a className="result-link" href={href} target="_blank" rel="noreferrer noopener">원본 기사 <ArrowUpRight size={14} /></a>}
        </article>
      })}
    </div>
  </ToolSection>
}

const LOCATION: Record<NonNullable<NearbyResult['location_source']>, string> = {
  home: '등록한 집', current: '현재 위치', selected_region: '지정 지역', work_site: '작업 현장',
}

const NEARBY_ISSUE: Partial<Record<NearbyResult['status'], string>> = {
  partial: '일부 검색 결과를 불러오지 못했습니다.', no_results: '검색 반경 안에서 업체를 찾지 못했습니다.',
  unconfigured: '현재 주변 업체 검색을 이용할 수 없습니다.',
  location_required: '검색 기준으로 사용할 집이나 지역을 선택해 주세요.',
  unsupported_query: '검색할 부품명이나 업체 업종을 구체적으로 입력해 주세요.',
  unavailable: '카카오 지역검색을 완료하지 못했습니다.',
}

function phoneHref(phone: string) {
  if (!/^[+0-9 ().-]+$/.test(phone)) return null
  const number = phone.replace(/[ ().-]/g, '')
  return /^\+?\d+$/.test(number) ? `tel:${number}` : null
}

function NearbyCards({ nearby, onLocation, usedRepresentativeRegion }: {
  nearby: NearbyResult; onLocation: () => void; usedRepresentativeRegion?: boolean
}) {
  const needsLogin = nearby.errors.includes('auth_required')
  const scope = usedRepresentativeRegion ? '대표동네' : nearby.location_source ? LOCATION[nearby.location_source] : undefined
  const center = [nearby.location_source === 'selected_region' && nearby.area ? redactSensitive(nearby.area) : null,
    nearby.radius_m != null ? `반경 ${nearby.radius_m.toLocaleString('ko-KR')}m` : null].filter(Boolean).join(' · ')
  return <ToolSection title="주변 업체" status={scope}>
    {center && <p className="section-note">{center}</p>}
    {NEARBY_ISSUE[nearby.status] && <p className="section-note">
      {needsLogin ? '등록한 집 주변 업체를 찾으려면 로그인해 주세요.' : nearby.status === 'location_required' && nearby.location_source === 'home'
        ? '선택한 집의 위치를 등록하거나 위치가 등록된 집을 선택해 주세요.' : NEARBY_ISSUE[nearby.status]}
    </p>}
    {nearby.status === 'location_required' && !needsLogin && <button type="button" className="text-button" onClick={onLocation}><MapPin size={15} />검색 위치 선택</button>}
    {nearby.places.length > 0 && <>
      <NearbyMap places={nearby.places} />
      <div className="result-grid nearby-grid">
        {nearby.places.map((place, index) => {
          const link = safeUrl(place.place_url)
          const phone = place.phone && phoneHref(place.phone)
          return <article className="result-card source-card nearby-card" key={`${place.place_url ?? place.name}-${index}`}>
            <div className="result-meta"><MapPin size={14} /><span>{place.category}</span></div>
            <h4>{redactSensitive(place.name)}</h4>
            <p>{redactSensitive(place.address)}</p><small>직선거리 {place.distance_m.toLocaleString('ko-KR')}m</small>
            <div className="place-links">
              {phone ? <a className="result-link" href={phone}><Phone size={13} />{place.phone}</a> : place.phone && <span>{place.phone}</span>}
              {link && <a className="result-link" href={link} target="_blank" rel="noreferrer noopener">카카오맵 <ArrowUpRight size={14} /></a>}
            </div>
          </article>
        })}
      </div>
      <p className="section-note">상품 재고와 영업 여부는 방문 전에 확인해 주세요.</p>
    </>}
  </ToolSection>
}

const VALUE_LABELS: Record<string, [string, string?]> = {
  result: ['결과', 'unit'], original: ['기준값', 'unit'], difference: ['변동값', 'unit'],
  percent: ['비율', '%'], percent_excluding_today: ['오늘 제외 경과 비율', '%'],
  percent_including_today: ['오늘 포함 경과 비율', '%'], allowance_percent: ['여유분', '%'],
  supply_price: ['공급가액', 'unit'], vat: ['부가가치세', 'unit'], total: ['합계', 'unit'],
  quantity: ['자재 수량', 'unit'], coverage_per_piece: ['개당 기준량', 'coverage_unit'],
  start_date: ['시작일'], end_date: ['종료일'], target_date: ['기준 날짜'], result_date: ['계산된 날짜'],
  as_of_date: ['계산 기준일'], date_difference_days: ['날짜 차이', '일'], total_days: ['전체 기간', '일'],
  days_excluding_today: ['오늘 제외', '일'], days_including_today: ['오늘 포함', '일'],
  days_before_target_excluding_today: ['기준일 전까지 · 오늘 제외', '일'],
  days_before_target_including_today: ['기준일 전까지 · 오늘 포함', '일'],
  inclusive_days: ['시작일과 종료일 포함', '일'], elapsed_days: ['경과 일수', '일'], offset: ['이동 기간', 'unit'],
}

function CalculationCard({ calculation }: { calculation: CalculationResult }) {
  const values = calculation.values
  const rows = Object.entries(values).flatMap(([key, value]) => {
    const field = VALUE_LABELS[key]
    if (!field) return []
    const [label, suffix] = field
    if (key === 'total' && calculation.operation === 'material_quantity') return [[key, '전체 작업량', `${value}${values.coverage_unit ?? ''}`]]
    const unit = suffix === 'unit' || suffix === 'coverage_unit' ? values[suffix] : suffix
    return [[key, label, `${value}${unit ?? ''}`]]
  })
  return <li>
    {calculation.status !== 'success' && <strong>{calculation.status === 'limit_exceeded' ? '계산 한도 초과' : '입력 확인 필요'}</strong>}
    <p>{redactSensitive(calculation.answer)}</p>
    {calculation.status === 'success' && rows.length > 0 && <details className="calculation-values">
      <summary>계산 세부 값</summary>
      <dl>{rows.map(([key, label, value]) => <div key={key}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </details>}
  </li>
}

export function ChatToolCards({ result, onLocation, usedRepresentativeRegion, newsSummaries }: {
  result: ChatResult; onLocation: () => void; usedRepresentativeRegion?: boolean; newsSummaries?: ReadonlyMap<number, string>
}) {
  const { news, weather, nearby, calculations = [] } = result.tools ?? {}
  const hasDisplayText = typeof result.display_answer === 'string' && Boolean(result.display_answer.trim())
  return <>
    {news ? <NewsCards news={news} searchStatus={result.search_status} summaries={newsSummaries} hasDisplayText={hasDisplayText} />
      : !hasDisplayText && result.done_reason === 'freshness_unverified' && <SearchFailure status={result.search_status} />}
    {weather && <WeatherCard weather={weather} onLocation={onLocation}
      hasFailureText={hasDisplayText && result.done_reason === 'freshness_unverified'} />}
    {nearby && <NearbyCards nearby={nearby} onLocation={onLocation} usedRepresentativeRegion={usedRepresentativeRegion} />}
    {result.display_answer === '' && result.done_reason === 'product_search' && result.products.length === 0 &&
      <ToolSection title="상품 검색"><p className="section-note">구매 후보를 확인하지 못했습니다. {SEARCH_STATUS[result.product_search_status]}.</p></ToolSection>}
    {calculations.length > 0 && <ToolSection title="계산 결과">
      <ul className="calculation-list">{calculations.map((calculation, index) => <CalculationCard key={index} calculation={calculation} />)}</ul>
    </ToolSection>}
  </>
}
