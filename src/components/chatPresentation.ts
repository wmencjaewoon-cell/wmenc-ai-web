import type { ListItem, Paragraph, RootContent } from 'mdast'
import { toString } from 'mdast-util-to-string'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import type { ChatResult, NewsResult, WeatherResult } from '../core/types'
import { productLinkKey, safeUrl } from './presentation'

const markdownParser = unified().use(remarkParse).use(remarkGfm)
const koreaClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function compact(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/(?<=\d)\.(?=\d)/g, '․')
    .replace(/[−-](?=\d)/g, '−').replace(/[^\p{L}\p{N}%°−․]/gu, '')
}

export function hasMarkdownText(markdown: string, text: string) {
  const expected = compact(text)
  return Boolean(expected && compact(markdown).includes(expected))
}

function koreanTime(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return value
  const parts = Object.fromEntries(koreaClock.formatToParts(date).map(part => [part.type, part.value]))
  return `${parts.month}/${parts.day} ${parts.hour}:${parts.minute}`
}

function weatherFacts(weather: WeatherResult) {
  const facts: string[] = []
  const observed = weather.observation
  if (observed) {
    const fields = [
      observed.temperature_c != null && `기온 ${observed.temperature_c}°C`,
      observed.humidity_percent != null && `습도 ${observed.humidity_percent}%`,
      observed.precipitation != null && `강수 형태 ${observed.precipitation}`,
    ].filter(field => typeof field === 'string')
    facts.push(`관측 ${koreanTime(observed.observed_at)} KST ${fields.join(', ')}`)
    facts.push(...fields)
    if (observed.temperature_c != null) facts.push(
      `현재 기온 ${observed.temperature_c}°C`, `현재 기온은 ${observed.temperature_c}°C입니다.`,
    )
  }

  if (weather.temperature_range_issued_at && weather.forecast_date) {
    const range = [
      weather.minimum_c != null && `최저 ${weather.minimum_c}°C`,
      weather.maximum_c != null && `최고 ${weather.maximum_c}°C`,
    ].filter(Boolean).join(', ')
    const day = weather.forecast_date.slice(5).replace('-', '/')
    facts.push(`${day} 최저·최고 예보 (${koreanTime(weather.temperature_range_issued_at)} KST 발표) ${range}`)
  }

  if (weather.forecast_issued_at && weather.forecasts.length) {
    const issued = `시간대별 예보 (${koreanTime(weather.forecast_issued_at)} KST 발표)`
    const forecasts = weather.forecasts.map(forecast => {
      const fields = [
        forecast.sky, forecast.precipitation && `강수 ${forecast.precipitation}`,
        forecast.temperature_c != null && `${forecast.temperature_c}°C`,
        forecast.precipitation_probability_percent != null && `강수 확률 ${forecast.precipitation_probability_percent}%`,
      ].filter(Boolean)
      return fields.length ? `${koreanTime(forecast.valid_at)} ${fields.join(', ')}` : ''
    }).filter(Boolean)
    facts.push(issued, ...forecasts, [issued, ...forecasts].join(' '))
  }

  if (weather.status === 'location_required') facts.push('날씨를 확인할 시·군·구나 지도에서 선택한 위치를 보내 주세요.')
  if (weather.status === 'unconfigured') facts.push('기상청 관측·예보 조회가 아직 설정되지 않았습니다.')
  if (weather.status === 'unavailable') facts.push('기상청의 관측·예보 데이터를 현재 확인할 수 없습니다.')
  return facts
}

function cardText(result: ChatResult) {
  const { repair_result: repair, tools } = result
  const facts = (tools?.calculations ?? []).map(calculation => calculation.answer)
  const headings = new Set<string>()
  const nearby = tools?.nearby
  if (nearby) {
    const visitNote = '거리는 기준 위치에서 잰 직선거리입니다. 상품 재고와 영업 여부는 방문 전에 확인해 주세요.'
    headings.add('주변 업체')
    headings.add('구매 가능성이 있는 주변 판매점')
    headings.add('주변 수리업체')
    for (const place of nearby.places) {
      const metres = place.distance_m
      const distances = [`${metres}m`]
      if (metres >= 1000) {
        distances.push(`${(metres / 1000).toFixed(1)}km`)
        if (metres % 100 === 50) distances.push(`${(Math.floor(metres / 100) / 10).toFixed(1)}km`)
      }
      for (const distance of distances) {
        const row = `${place.name} ${distance} ${place.address}`
        facts.push(row, `${row} ${visitNote}`, `${place.name} ${place.address} ${distance}`,
          `${place.name} ${distance} 주소 ${place.address}`)
        if (place.store_type) facts.push(`${place.name} ${place.store_type} ${distance} ${place.address}`)
      }
    }
    if (nearby.status === 'location_required') facts.push(
      '선택한 집의 지도 위치를 등록하거나 위치가 등록된 집을 선택해 주세요.',
      '주변 업체를 검색할 지역이나 위치를 선택해 주세요. 현재 위치는 사용에 동의한 경우에 사용할 수 있습니다.',
    )
    if (nearby.status === 'unsupported_query') facts.push(
      '찾을 부품이나 업체 업종을 구체적으로 알려 주세요. 예를 들어 철물점이나 샤워기 호스를 검색할 수 있습니다.',
    )
    if (nearby.status === 'unconfigured' || nearby.status === 'unavailable') facts.push('카카오 지역검색 결과를 현재 확인할 수 없습니다.')
    if (nearby.status === 'no_results') {
      const empty = '설정한 반경에서 요청 업종에 맞는 업체를 찾지 못했습니다.'
      facts.push(empty, [empty, nearby.notice].filter(Boolean).join(' '))
    }
    if (nearby.places.length) facts.push(visitNote, '거리는 기준 위치에서 잰 직선거리입니다. 영업 여부는 방문 전에 확인해 주세요.')
    if (nearby.notice) facts.push(nearby.notice)
  }
  if (tools?.weather) {
    headings.add(`${tools.weather.area || '선택한 지역'} 기상청 관측과 예보`)
    headings.add(`${tools.weather.area ? tools.weather.area + ' ' : ''}날씨`)
    facts.push(...weatherFacts(tools.weather))
    if (!result.tools?.news?.articles.length && !repair && result.sources.length) {
      headings.add('웹 검색 요약에서 확인한 내용')
      for (const source of result.sources) if (safeUrl(source.url) && source.content) facts.push(`[${source.id}] ${source.content}`)
    }
  }
  if (repair) {
    headings.add('작업 중단 조건')
    headings.add('안전하게 확인할 사항')
    headings.add('전문가 점검 사항')
    headings.add('가능한 원인')
    facts.push(...repair.stop_conditions, ...repair.safe_checks, ...repair.professional_checks, ...repair.limitations, repair.limitations.join(' '))
    for (const cause of repair.possible_causes) {
      facts.push(`${cause.name} ${cause.reason}`, `${cause.name} ${cause.reason} 미확인: ${cause.unverified}`)
    }
    const canShowSteps = repair.procedure_status !== 'validation_failed' && repair.repair_steps.length > 0
    if (canShowSteps) {
      headings.add('수리 방법')
      headings.add('수리 단계')
      headings.add('상세 수리 단계')
      for (const step of repair.repair_steps) {
        facts.push(
          `${step.title} ${step.description}`,
          `${step.title} ${step.description} 주의: ${step.precautions} 완료 확인: ${step.completion_check}`,
        )
      }
    }
    if (repair.tools.length) facts.push(`공구 ${repair.tools.map(item => item.name).join(', ')}`)
    if (repair.parts.length) facts.push(`부품 ${repair.parts.map(item => item.name).join(', ')}`,
      `부품 ${repair.parts.map(item => item.purchase_condition ? `${item.name} (${item.purchase_condition})` : item.name).join(', ')}`)
    if (repair.procedure_status === 'reviewed') {
      headings.add(`${repair.issue_area} 교체 방법`)
      if (repair.applicability?.length) {
        facts.push('다음 조건에 해당할 때 적용할 수 있습니다.', ...repair.applicability)
      }
      if (repair.tools.length) facts.push(`준비물과 공구 ${repair.tools.map(item => item.name).join(', ')}`)
    }
    for (const source of repair.sources) {
      if (safeUrl(source.url)) facts.push(`[${source.id}] ${source.title}`)
    }
  }
  const news = tools?.news
  if (news?.articles.length) {
    headings.add('뉴스')
    headings.add('웹 검색 요약에서 확인한 내용')
    facts.push('웹 검색 요약에서 기사 게시일 또는 뉴스 판본 날짜를 확인했습니다.')
    if (news.status === 'latest_available' && news.requested_date) {
      const dates = [...new Set(news.articles.map(article => article.publication_date ?? article.edition_date).filter(Boolean))].sort().reverse()
      const fallback = `${news.requested_date} 날짜의 기사를 확인하지 못해 최근 자료를 보여드립니다.`
      facts.push(fallback, `${fallback} 확인된 기사 게시일 또는 판본 날짜는 ${dates.join(', ')}입니다.`,
        '오늘 날짜의 최신 뉴스는 아직 업데이트되지 않았습니다.')
    }
  }
  if (result.done_reason === 'repetition') facts.push('답변 중단 · 같은 내용이 반복되어 생성을 중단했습니다. 위 내용은 완성된 답변이 아닙니다.')
  if (result.done_reason === 'length') facts.push('답변 중단 · 모델의 출력 한도에 도달했습니다. 위 내용은 완성된 답변이 아닙니다.')
  return {
    facts: new Set(facts.map(compact).filter(Boolean)),
    headings: new Set([...headings].map(compact)),
  }
}

function titleSimilarity(text: string, title: string) {
  const value = compact(text)
  const subject = compact(title)
  if (subject.length >= 4 && value.includes(subject)) return 1
  if (value.length < 6 || subject.length < 6) return value === subject ? 1 : 0
  if (subject.includes(value)) return 1
  if (subject.length >= 7 && value.startsWith(subject.slice(0, 7))) return .65
  const phrases = new Set(Array.from({ length: subject.length - 2 }, (_, index) => subject.slice(index, index + 3)))
  const matches = [...phrases].filter(phrase => value.includes(phrase)).length
  return matches >= 4 ? matches / Math.min(phrases.size, value.length - 2) : 0
}

type Article = NewsResult['articles'][number]

// Core sometimes appends a verbatim source after a model-written item on the same line.
function removeNewsExcerpt(text: string, articles: Article[]) {
  for (const article of articles) {
    if (article.source_id == null) continue
    const marker = `[${article.source_id}]`
    const at = text.lastIndexOf(marker)
    if (at < 0) continue
    const cited = compact(text.slice(at + marker.length))
    if (cited === compact(article.summary) || cited === compact(article.title)) {
      text = text.slice(0, at).replace(/[-*]\s*$/, '').trimEnd()
    }
  }
  return text
}

function articleSummary(
  paragraph: Paragraph, text: string, articles: Article[], summaries: Map<number, string>, allowParaphrase: boolean,
) {
  const plain = removeNewsExcerpt(toString(paragraph), articles)
  if (!plain.trim()) return ''
  const first = paragraph.children[0]
  const boldOrLink = first?.type === 'strong' || first?.type === 'link'
  const lead = boldOrLink ? toString(first) : plain
  const link = first?.type === 'link' ? safeUrl(first.url) : null
  const exact = articles.findIndex(article => {
    const value = compact(plain)
    return value === compact(article.title) || value === compact(article.summary)
  })
  if (exact !== -1) return ''
  if (!allowParaphrase && !boldOrLink) return text
  const ranked = articles.map((article, index) => ({
    index, score: link && link === safeUrl(article.url) ? 1 : titleSimilarity(lead, article.title),
  })).sort((a, b) => b.score - a.score)
  const best = ranked[0]
  if (!best || best.score < .35 || ranked[1]?.score >= best.score - .12) return text

  const article = articles[best.index]
  const detail = (boldOrLink && plain.startsWith(lead) ? plain.slice(lead.length) : plain).replace(/^[\s:·–—-]+/, '').trim()
  if (!detail || compact(detail) === compact(article.summary)) return ''
  const existing = summaries.get(best.index)
  if (existing && !compact(detail).includes(compact(existing))) {
    return compact(existing).includes(compact(detail)) ? '' : text
  }
  summaries.set(best.index, detail)
  return ''
}

function withoutMerchantLinkBlock(markdown: string, result: ChatResult) {
  const links = new Set([
    ...(result.merchant_search_links ?? []).map(link => productLinkKey(link.url)),
    ...result.products.map(product => productLinkKey(product.fallback_search_url)),
  ].filter(Boolean))
  if (!links.size || !markdown.includes('공식 상품 검색 페이지')) return markdown

  const { children } = markdownParser.parse(markdown)
  const removals: { start: number; end: number }[] = []
  function removeBlock(first: RootContent | ListItem, last = first) {
    const start = first.position?.start.offset
    const end = last.position?.end.offset
    if (start !== undefined && end !== undefined) removals.push({ start, end })
  }
  for (const [index, node] of children.entries()) {
    const heading = children[index - 1]
    if (node.type !== 'list' || !heading || !['heading', 'paragraph'].includes(heading.type)
      || toString(heading).trim() !== '공식 상품 검색 페이지') continue
    const linkedItems = node.children.filter(item => {
      const paragraph = item.children[0]
      if (item.children.length !== 1 || paragraph?.type !== 'paragraph' || paragraph.children.length !== 1) return false
      const link = paragraph.children[0]
      return link?.type === 'link' && links.has(productLinkKey(link.url))
    })
    if (linkedItems.length === node.children.length) {
      removeBlock(heading, node)
    } else {
      for (const item of linkedItems) removeBlock(item)
    }
  }
  for (const { start, end } of removals.reverse()) markdown = markdown.slice(0, start) + markdown.slice(end)
  return removals.length ? markdown.trim() : markdown
}

export function presentChat(result: ChatResult) {
  const newsSummaries = new Map<number, string>()
  if (typeof result.display_answer === 'string') return { markdown: withoutMerchantLinkBlock(result.display_answer, result), newsSummaries }
  const answer = withoutMerchantLinkBlock(result.answer, result)
  if (!result.repair_result && !result.tools && !['repetition', 'length'].includes(result.done_reason ?? '')) {
    return { markdown: answer, newsSummaries }
  }
  const articles = result.tools?.news?.articles ?? []
  const { facts, headings } = cardText(result)
  if (!facts.size && !headings.size && !articles.length && !result.repair_result) {
    return { markdown: answer, newsSummaries }
  }
  const imageUrls = new Set(result.images.flatMap(image => [safeUrl(image.image_url), safeUrl(image.thumbnail_url)].filter(Boolean)))
  const tree = markdownParser.parse(answer)
  const raw = (node: RootContent | ListItem) => answer.slice(node.position?.start.offset, node.position?.end.offset)
  const newsHeading = /뉴스|기사|웹 검색 요약/
  let inNews = false

  function paragraphText(node: Paragraph, text: string, allowParaphrase: boolean) {
    if (facts.has(compact(toString(node)))) return ''
    const first = node.children[0]
    if (node.children.length === 1 && (first?.type === 'link' || first?.type === 'image') && imageUrls.has(safeUrl(first.url))) return ''
    if (!articles.length) return text
    const remaining = removeNewsExcerpt(text, articles)
    return remaining.trim() ? articleSummary(node, remaining, articles, newsSummaries, allowParaphrase) : ''
  }

  const blocks = tree.children.map(node => {
    if (node.type === 'heading') inNews = newsHeading.test(toString(node))
    if (node.type === 'paragraph') return paragraphText(node, raw(node), inNews)
    if (node.type !== 'list') return raw(node)
    const items = node.children.map(item => {
      if (facts.has(compact(toString(item)))) return ''
      const first = item.children[0]
      return first?.type === 'paragraph' && item.children.length === 1
        ? paragraphText(first, raw(item), !node.ordered || inNews) : raw(item)
    })
    return items.filter(Boolean).join(node.spread ? '\n\n' : '\n')
  })
  for (const [index, node] of tree.children.entries()) {
    if (node.type !== 'heading') continue
    const heading = compact(toString(node))
    if (!headings.has(heading)) continue
    let next = index + 1
    while (next < blocks.length && !blocks[next].trim()) next++
    const newsHeadingRepeated = ['뉴스', '웹검색요약에서확인한내용'].includes(heading) && next > index + 1
    if (next === blocks.length || tree.children[next].type === 'heading' || newsHeadingRepeated) blocks[index] = ''
  }
  return { markdown: blocks.filter(block => block.trim()).join('\n\n'), newsSummaries }
}

export function incompleteReason(reason?: string | null) {
  if (reason === 'repetition') return '반복 출력으로 생성을 중단했습니다.'
  if (reason === 'length') return '출력 한도에 도달했습니다.'
  return '모델이 답변을 끝까지 생성하지 못했습니다.'
}
