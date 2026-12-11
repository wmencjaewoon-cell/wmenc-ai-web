import {
  ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Cloud, CloudDrizzle, CloudFog, CloudHail,
  CloudLightning, CloudRain, CloudSnow, CloudSun, Droplet, DropletOff, Droplets, Snowflake, Sun, Wind,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { redactSensitive } from '../core/errors'
import type { DailyForecast, WeatherHour, WeatherPeriod, WeatherResult, WeatherSource } from '../core/types'
import { safeUrl, timeLabel } from './presentation'

const DATE_IN_KOREA = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
})
const HOUR_IN_KOREA = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const LOCATION = {
  home: '등록한 집', current: '현재 위치', selected_region: '지정 지역', work_site: '작업 현장', representative_region: '대표동네',
}
const SERVICE = { observation: '관측', ultra_short: '초단기', short: '단기', mid: '중기' }
const PERIOD = { am: '오전', pm: '오후', day: '하루' }
const PROBABILITY = { day: '하루 강수 확률', period_max: '오전·오후 중 최대 강수 확률', hourly_max: '시간대 중 최대 강수 확률' }
const WEATHER_NOTICES = {
  kma_date_out_of_range: '공개 예보 범위에 포함되지 않은 날짜가 있습니다.',
  kma_hour_unavailable: '요청한 시각의 별도 예보가 없습니다. 표시된 예보의 실제 시각을 확인해 주세요.',
  kma_previous_issuance: '이전 발표분이 포함되어 있습니다. 각 예보의 발표 시각을 확인해 주세요.',
  kma_invalid_date: '날짜 또는 조회 시각을 확인해 주세요.',
}
const PROVIDER_FAILURES = [
  'kma_credentials', 'kma_invalid_response', 'kma_quota', 'kma_timeout', 'kma_unavailable', 'kma_local_rate_limited', 'kma_key_encoding',
]

type Temperatures = Pick<DailyForecast, 'minimum_c' | 'maximum_c'>
type TemperatureDomain = { low: number; high: number }

function koreanDate(value?: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return undefined
  return DATE_IN_KOREA.format(new Date(value))
}

function sourceLabel(source: WeatherSource) {
  return [
    source.area && redactSensitive(source.area), `${SERVICE[source.service]} 발표 ${timeLabel(source.issued_at)}`,
  ].filter(Boolean).join(' · ')
}

function sameSource(left: WeatherSource, right?: WeatherSource | null) {
  return right != null && left.service === right.service && left.issued_at === right.issued_at && left.area === right.area && left.url === right.url
}

function temperatureRange(range?: Temperatures) {
  const { minimum_c, maximum_c } = range ?? {}
  return [minimum_c != null && `최저 ${minimum_c}°C`, maximum_c != null && `최고 ${maximum_c}°C`].filter(Boolean).join(' · ')
}

function conditionLabel(sky?: string | null, precipitation?: string | null) {
  if (precipitation === '없음' || precipitation === '강수 없음') return sky || '강수 없음'
  return [...new Set([sky, precipitation].filter(Boolean))].join(' · ')
}

function weatherSymbol(condition: string): { Icon: LucideIcon; tone: string; Detail?: LucideIcon } | undefined {
  if (/천둥|번개|뇌우/.test(condition)) return { Icon: CloudLightning, tone: 'rain' }
  if (/진눈깨비|비\s*(?:또는|와|\/)\s*눈|빗방울.*눈날림|눈\s*(?:또는|과|\/)\s*비/.test(condition)) {
    return { Icon: CloudRain, Detail: Snowflake, tone: 'rain' }
  }
  if (/우박/.test(condition)) return { Icon: CloudHail, tone: 'rain' }
  if (/눈/.test(condition)) return { Icon: CloudSnow, tone: 'rain' }
  if (/빗방울|이슬비/.test(condition)) return { Icon: CloudDrizzle, tone: 'rain' }
  if (/비|소나기/.test(condition)) return { Icon: CloudRain, tone: 'rain' }
  if (/안개|박무|연무/.test(condition)) return { Icon: CloudFog, tone: 'cloud' }
  if (/흐림|흐리|흐린|흐리고/.test(condition)) return { Icon: Cloud, tone: 'cloud' }
  if (/구름/.test(condition)) return { Icon: CloudSun, tone: 'cloud' }
  if (/맑/.test(condition)) return { Icon: Sun, tone: 'sun' }
  if (condition === '강수 없음') return { Icon: DropletOff, tone: 'cloud' }
}

function WeatherGlyph({ condition, size, label = condition, showLabel = false }: {
  condition: string; size: number; label?: string; showLabel?: boolean
}) {
  if (!condition) return null
  const symbol = weatherSymbol(condition)
  if (!symbol) return <span className="weather-condition-text">{redactSensitive(label)}</span>
  const { Icon, tone, Detail } = symbol
  return <span className={`weather-glyph weather-glyph-${tone}`} title={redactSensitive(label)}
    role={showLabel ? undefined : 'img'} aria-label={showLabel ? undefined : redactSensitive(label)}>
    {Detail ? <span className="weather-glyph-mixed" aria-hidden="true">
      <Icon size={size} strokeWidth={1.65} /><Detail size={Math.round(size * .5)} />
    </span> : <Icon size={size} strokeWidth={1.65} aria-hidden="true" />}
    {showLabel && <span>{redactSensitive(label)}</span>}
  </span>
}

function CurrentWeather({ observation, range, rangeIssuedAt }: {
  observation: NonNullable<WeatherResult['observation']>; range?: Temperatures; rangeIssuedAt?: string | null
}) {
  const forecast = temperatureRange(range)
  const condition = conditionLabel(null, observation.precipitation)
  const metrics = [
    { label: '습도', value: observation.humidity_percent, unit: '%', Icon: Droplets },
    { label: '풍속', value: observation.wind_speed_mps, unit: 'm/s', Icon: Wind },
    { label: '1시간 강수량', value: observation.precipitation_mm_1h, unit: 'mm', Icon: Droplet },
  ].filter(metric => metric.value != null)
  return <div className="weather-current">
    <div className="weather-current-summary">
      <div>
        <h4>현재 관측</h4>
        <p className="weather-meta"><time dateTime={observation.observed_at}>{timeLabel(observation.observed_at)}</time>
          {observation.source?.area && ` · ${redactSensitive(observation.source.area)}`}
        </p>
        {observation.temperature_c != null && <strong className="observed-temperature">{observation.temperature_c}<span>°C</span></strong>}
        {forecast && <p className="weather-current-range"><span>당일 기온 예보</span> {forecast}</p>}
        {forecast && rangeIssuedAt && <p className="weather-meta">발표 {timeLabel(rangeIssuedAt)}</p>}
      </div>
      <WeatherGlyph condition={condition} size={40} showLabel />
    </div>
    {metrics.length > 0 && <dl className="weather-metrics">{metrics.map(({ label, value, unit, Icon }) => <div key={label}>
      <dt><Icon size={15} aria-hidden="true" />{label}</dt><dd>{value}<span>{unit}</span></dd>
    </div>)}</dl>}
  </div>
}

function scrollEdges(list: HTMLElement, before: { previous: boolean; next: boolean }) {
  const previous = list.scrollLeft > 2
  const next = list.scrollLeft + list.clientWidth < list.scrollWidth - 2
  return previous === before.previous && next === before.next ? before : { previous, next }
}

function HourlyWeather({ hours, date, legacyIssuedAt }: { hours: WeatherHour[]; date?: string | null; legacyIssuedAt?: string | null }) {
  const list = useRef<HTMLUListElement>(null)
  const listId = useId()
  const [edges, setEdges] = useState({ previous: false, next: false })
  useEffect(() => {
    const element = list.current
    if (!element) return
    const observer = new ResizeObserver(() => setEdges(before => scrollEdges(element, before)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [hours.length])

  function scroll(direction: number) {
    const element = list.current
    if (!element) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollBy({ left: direction * element.clientWidth * .8, behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  const firstSource = hours[0]?.source
  const commonSource = firstSource && hours.every(hour => sameSource(firstSource, hour.source)) ? firstSource : null
  const canScroll = edges.previous || edges.next
  const headingId = `${listId}-heading`
  return <section className="weather-hourly" aria-labelledby={headingId}>
    <div className="weather-section-heading">
      <h4 id={headingId}>시간대별 예보</h4>
      {date && <time className="weather-meta" dateTime={date}>{date}</time>}
      {canScroll && <div className="weather-scroll-controls">
        <button type="button" aria-label="이전 시간대" aria-controls={listId} disabled={!edges.previous} onClick={() => scroll(-1)}><ChevronLeft size={17} /></button>
        <button type="button" aria-label="다음 시간대" aria-controls={listId} disabled={!edges.next} onClick={() => scroll(1)}><ChevronRight size={17} /></button>
      </div>}
    </div>
    {commonSource ? <p className="weather-meta">{sourceLabel(commonSource)}</p>
      : legacyIssuedAt && <p className="weather-meta">발표 {timeLabel(legacyIssuedAt)}</p>}
    <ul className="weather-hour-strip" id={listId} ref={list} aria-labelledby={headingId} role="list"
      tabIndex={canScroll ? 0 : undefined} onScroll={event => {
        const element = event.currentTarget
        setEdges(before => scrollEdges(element, before))
      }}>
      {hours.map(hour => {
        const timestamp = new Date(hour.valid_at)
        const time = Number.isFinite(timestamp.getTime()) ? HOUR_IN_KOREA.format(timestamp) : hour.valid_at
        const condition = conditionLabel(hour.sky, hour.precipitation)
        return <li className="weather-hour" key={hour.valid_at}>
          <time dateTime={hour.valid_at} title={timeLabel(hour.valid_at)}>{time}</time>
          <WeatherGlyph condition={condition} size={25} />
          {hour.temperature_c != null && <strong>{hour.temperature_c}°C</strong>}
          {hour.precipitation_probability_percent != null && <span className="weather-probability" title="강수 확률">
            <Droplet size={12} aria-hidden="true" /><span className="sr-only">강수 확률 </span>{hour.precipitation_probability_percent}%
          </span>}
          {hour.precipitation_amount && hour.precipitation_amount !== `강수 ${hour.precipitation}` &&
            <small>{redactSensitive(hour.precipitation_amount)}</small>}
          {!commonSource && hour.source && <small>{sourceLabel(hour.source)}</small>}
        </li>
      })}
    </ul>
  </section>
}

function PeriodWeather({ periods, label, source }: { periods: WeatherPeriod[]; label: string; source?: WeatherSource | null }) {
  if (!periods.length) return null
  return <div className="weather-periods">
    <strong>{label}</strong>
    {source && <p className="weather-meta">{sourceLabel(source)}</p>}
    <ul className="weather-period-list" role="list">{periods.map(period => <li key={period.period}>
      <div><strong>{PERIOD[period.period]}</strong>
        {period.precipitation_probability_percent != null && <span className="weather-probability">
          <Droplet size={12} aria-hidden="true" /><span className="sr-only">강수 확률 </span>{period.precipitation_probability_percent}%
        </span>}
      </div>
      <WeatherGlyph condition={period.conditions ?? ''} size={18} showLabel />
    </li>)}</ul>
  </div>
}

function dayConditions(day: DailyForecast) {
  const periods = day.periods.some(period => period.conditions) ? day.periods : day.hourly_periods
  const conditions = periods.flatMap(period => period.conditions ? [{ condition: period.conditions, label: `${PERIOD[period.period]} ${period.conditions}` }] : [])
  if (conditions.length) {
    return conditions.every(entry => entry.condition === conditions[0].condition)
      ? [{ condition: conditions[0].condition, label: conditions.map(entry => entry.label).join(' · ') }] : conditions
  }
  const hour = day.hourly.find(entry => entry.sky || entry.precipitation)
  if (!hour) return []
  const condition = conditionLabel(hour.sky, hour.precipitation)
  return [{ condition, label: `${timeLabel(hour.valid_at)} 예보 · ${condition}` }]
}

function TemperatureBand({ day, domain }: { day: DailyForecast; domain?: TemperatureDomain }) {
  const { minimum_c: minimum, maximum_c: maximum } = day
  const first = minimum ?? maximum
  const last = maximum ?? minimum
  let plot
  if (domain && first != null && last != null && first <= last) {
    const scale = domain.high - domain.low
    const start = scale ? (first - domain.low) / scale * 100 : 50
    const width = scale ? (last - first) / scale * 100 : 0
    plot = <span className="weather-band" aria-hidden="true">{width > 0
      ? <span className="weather-band-segment" style={{ insetInlineStart: `${start}%`, width: `${width}%` }} />
      : <span className="weather-band-point" style={{ insetInlineStart: `${start}%` }} />}</span>
  }
  return <span className="weather-day-range">
    <span className="weather-low">{minimum != null && <><span className="sr-only">최저 </span>{minimum}°</>}</span>
    {plot}
    <span className="weather-high">{maximum != null && <><span className="sr-only">최고 </span>{maximum}°</>}</span>
  </span>
}

function DateForecast({ day, domain, featured }: { day: DailyForecast; domain?: TemperatureDomain; featured: boolean }) {
  const minimum = day.minimum_c != null ? day.minimum_source : null
  const maximum = day.maximum_c != null ? day.maximum_source : null
  const sharedSource = minimum && maximum && sameSource(minimum, maximum) ? minimum : null
  const hours = featured ? [] : day.hourly
  const hasDetails = Boolean(minimum || maximum || day.periods.length || day.hourly_periods.length || hours.length)
  const probabilityLabel = day.precipitation_probability_basis ? PROBABILITY[day.precipitation_probability_basis] : '강수 확률'
  const summary = <>
    <span className="weather-day-date">
      {day.weekday && <strong>{day.weekday}</strong>}<time dateTime={day.date}>{day.date}</time>
    </span>
    <span className="weather-day-glyphs">{dayConditions(day).map(entry =>
      <WeatherGlyph key={entry.label} condition={entry.condition} label={entry.label} size={19} />)}</span>
    <span className="weather-probability" title={day.precipitation_probability_percent != null ? probabilityLabel : undefined}>
      {day.precipitation_probability_percent != null && <>
        <Droplet size={12} aria-hidden="true" /><span className="sr-only">{probabilityLabel} </span>{day.precipitation_probability_percent}%
      </>}
    </span>
    <TemperatureBand day={day} domain={domain} />
  </>

  return <li className="weather-day">{hasDetails ? <details>
    <summary className="weather-day-row">{summary}<ChevronDown className="weather-day-chevron" size={15} aria-hidden="true" /></summary>
    <div className="weather-day-detail">
      {sharedSource ? <p className="weather-meta">최저·최고 · {sourceLabel(sharedSource)}</p> : <>
        {minimum && <p className="weather-meta">최저 · {sourceLabel(minimum)}</p>}
        {maximum && <p className="weather-meta">최고 · {sourceLabel(maximum)}</p>}
      </>}
      <PeriodWeather periods={day.periods} label="중기 예보" source={day.period_source} />
      <PeriodWeather periods={day.hourly_periods} label="단기 시간대 요약" />
      {hours.length > 0 && <HourlyWeather hours={hours} />}
    </div>
  </details> : <div className="weather-day-row">{summary}</div>}</li>
}

function WeatherSourceLinks({ weather }: { weather: WeatherResult }) {
  const sources = [weather.observation?.source, weather.outlook?.source, ...(weather.daily_forecasts ?? []).flatMap(day =>
    [day.minimum_source, day.maximum_source, day.period_source, ...day.hourly.map(hour => hour.source)])]
  const links = new Map<string, string>()
  for (const source of sources) {
    const url = safeUrl(source?.url, 'https:')
    if (url && source) links.set(url, source.service === 'mid' ? '기상청 중기 자료 출처' : '기상청 단기 자료 출처')
  }
  const fallback = safeUrl(weather.source_url, 'https:')
  if (!links.size && fallback) links.set(fallback, '기상청 자료 출처')
  if (!links.size) return null
  return <div className="weather-links">{[...links].map(([url, label]) =>
    <a key={url} className="result-link" href={url} target="_blank" rel="noreferrer noopener">{label} <ArrowUpRight size={14} /></a>)}</div>
}

export function WeatherCard({ weather, onLocation, hasFailureText }: {
  weather: WeatherResult; onLocation: () => void; hasFailureText: boolean
}) {
  const observed = weather.observation
  const issues = new Set([...weather.errors, ...(weather.issues ?? []).map(issue => issue.code)])
  const failure = weather.status === 'unconfigured' ? '현재 날씨 조회를 이용할 수 없습니다.'
    : weather.status === 'location_required' ? '날씨를 확인할 지역을 선택해 주세요.'
      : weather.status === 'unavailable' && issues.has('kma_no_data') ? '해당 시점의 관측·예보 자료가 없습니다.'
        : weather.status === 'unavailable' ? '기상청 관측·예보를 조회하지 못했습니다.' : undefined
  const partial = weather.status === 'partial' && (PROVIDER_FAILURES.some(code => issues.has(code)) ? '일부 조회 실패' : '일부 자료')
  const location = weather.location_source && LOCATION[weather.location_source]
  const dates = [...new Set([weather.requested_start_date, weather.requested_end_date].filter(Boolean))].join(' ~ ')
  const days = weather.daily_forecasts?.toSorted((left, right) => left.date.localeCompare(right.date))
  const observationDay = koreanDate(observed?.observed_at)
  const currentRange = days?.find(day => day.date === observationDay)
    ?? (!days && observationDay && weather.forecast_date === observationDay ? weather : undefined)
  const selectedDate = koreanDate(weather.requested_forecast_at ?? undefined) ?? observationDay ?? weather.requested_start_date
  const selectedDay = days?.find(day => day.date === selectedDate && day.hourly.length) ?? days?.find(day => day.hourly.length)
  const hours = days ? selectedDay?.hourly : weather.forecasts
  const temperatures = days?.flatMap(day => [day.minimum_c, day.maximum_c]).filter((value): value is number => value != null)
  const domain = temperatures?.length ? { low: Math.min(...temperatures), high: Math.max(...temperatures) } : undefined
  const legacyRange = !days && !currentRange ? temperatureRange(weather) : ''

  return <section className="report-section chat-tool weather-card">
    <header className="weather-header">
      <div className="weather-section-heading">
        <h3>{weather.area ? `${redactSensitive(weather.area)} 날씨` : '날씨'}</h3>
        {location && <span className="weather-meta">{location}</span>}
        {partial && <span className="weather-partial">{partial}</span>}
      </div>
      {dates && <p className="weather-meta">요청 기간 {dates}</p>}
      {weather.requested_forecast_at && <p className="weather-meta">요청 시각 <time dateTime={weather.requested_forecast_at}>
        {timeLabel(weather.requested_forecast_at)}
      </time></p>}
      {failure && !hasFailureText && <p className="weather-meta">{failure}</p>}
      {weather.status === 'location_required' && <button type="button" className="text-button" onClick={onLocation}>검색 위치 선택</button>}
    </header>
    {observed && <CurrentWeather observation={observed} range={currentRange}
      rangeIssuedAt={days ? undefined : weather.temperature_range_issued_at} />}
    {legacyRange && <div className="weather-legacy-range">
      <h4>{weather.forecast_date ? `${weather.forecast_date} ` : ''}최저·최고 기온 예보</h4>
      <p>{legacyRange}</p>
      {weather.temperature_range_issued_at && <p className="weather-meta">발표 {timeLabel(weather.temperature_range_issued_at)}</p>}
    </div>}
    {hours && hours.length > 0 && <HourlyWeather hours={hours} date={selectedDay?.date ?? weather.forecast_date}
      legacyIssuedAt={days ? undefined : weather.forecast_issued_at} />}
    {Boolean(days?.length) && <div className="weather-daily">
      <div className="weather-section-heading"><h4>날짜별 예보</h4>
        {domain && <span className="weather-meta">최저–최고 기온</span>}
      </div>
      <ul className="weather-days" role="list">{days?.map(day =>
        <DateForecast key={day.date} day={day} domain={domain} featured={selectedDay === day} />)}</ul>
    </div>}
    {weather.outlook && <div className="weather-outlook">
      <h4>중기 전망</h4><p className="weather-meta">{sourceLabel(weather.outlook.source)}</p><p>{redactSensitive(weather.outlook.text)}</p>
    </div>}
    {(Boolean(weather.missing_dates?.length) || Object.keys(WEATHER_NOTICES).some(code => issues.has(code))) && <div className="weather-notices">
      {Boolean(weather.missing_dates?.length) && <p>예보 자료가 없는 날짜 · {weather.missing_dates?.join(', ')}</p>}
      {Object.entries(WEATHER_NOTICES).map(([code, message]) => issues.has(code) && <p key={code}>{message}</p>)}
    </div>}
    <WeatherSourceLinks weather={weather} />
  </section>
}
