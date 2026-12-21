import type { AnalysisResult, Difficulty, ManualStatus, MerchantSearchLink, Phase, Product, Risk, SearchImage, SearchStatus, SpecialistAction } from '../core/types'
import type { Answer } from '../core/conversation'
import { redactSensitive, userErrorMessage } from '../core/errors'

const TIME_IN_KOREA = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function timeLabel(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const time = Date.parse(value)
  return Number.isFinite(time) ? `${TIME_IN_KOREA.format(time)} KST` : value
}

export const RISK: Record<Risk, string> = { low: '낮음', medium: '보통', high: '높음', unknown: '확인 필요' }
export const DIFFICULTY: Record<Difficulty, string> = { easy: '쉬움', moderate: '보통', hard: '어려움', unknown: '확인 필요' }
export const ACTION: Record<SpecialistAction, string> = {
  self_repair: '셀프 수리 가능', complex: '복합 작업', expert_required: '전문가 점검 필요',
  needs_more_info: '추가 확인 필요', emergency: '긴급 대응 필요',
}
export const MANUAL: Record<ManualStatus, string> = {
  not_requested: '안내 생성 대상 없음', validated: '검증 통과', reviewed_guide: '검토 가이드 적용', unavailable: '안내를 검증하지 못함',
}
export const PHASE: Record<Phase, string> = { prepare: '준비', compatibility: '호환 확인', remove: '분리', repair: '작업', verify: '마무리 확인' }
export const ANALYSIS_STATUS: Record<AnalysisResult['status'], string> = {
  completed: '분석 완료', needs_more_info: '추가 확인 필요', limited: '제한된 분석', emergency: '긴급 대응', failed: '분석 실패',
}
export const SEARCH_STATUS: Record<SearchStatus, string> = {
  skipped: '건너뜀', disabled: '비활성화', blocked: '차단됨', no_query: '검색어 없음',
  success: '완료', partial: '일부 완료', no_results: '결과 없음', unavailable: '사용 불가', timeout: '시간 초과', error: '오류',
}

export function safeUrl(value?: string | null, protocol?: 'https:') {
  if (!value || redactSensitive(value) !== value) return null
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || (protocol && url.protocol !== protocol) || url.username || url.password) return null
    return url.href
  } catch {
    return null
  }
}

export function hostOf(value: string) {
  const url = safeUrl(value)
  return url ? new URL(url).hostname : ''
}

export function searchImageUrls(image: SearchImage) {
  return [...new Set([safeUrl(image.thumbnail_url), safeUrl(image.image_url)].filter(url => url !== null))]
}

export function productLinkKey(value?: string | null) {
  return safeUrl(value)?.split('#', 1)[0]
}

export function isProductDetail(product: Product) {
  return product.link_type === 'product_page' && product.link_status !== 'official_search'
}

export function uniqueProductDetails(products: Product[]) {
  const seen = new Set<string>()
  return products.filter(product => {
    if (!isProductDetail(product)) return false
    const key = productLinkKey(product.product_url) ?? productLinkKey(product.source_url) ?? `product:${product.id}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function productFallbackUrl(product: Product, merchantLinks: MerchantSearchLink[]) {
  return safeUrl(product.fallback_search_url) ?? safeUrl(merchantLinks.find(link => link.product_id === product.id)?.url)
}

export function seconds(value?: number | null) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? `${value.toFixed(2)}초` : '—'
}

export function answerText(answer: Answer) {
  const analysis = answer.analysis
  const report = analysis?.report
  if (!analysis || !report) return redactSensitive(answer.text || analysis?.clarification?.question
    || (answer.error ? userErrorMessage(answer.error, analysis ? 'analysis' : 'chat') : ''))
  const presentation = analysis.presentation ?? analysis.diagnostics
  const steps = analysis.steps.map((step, index) => `${index + 1}. ${step.title}\n\n   ${step.detail}`).join('\n\n')
  const bullets = (title: string, items: string[]) => items.length
    ? `### ${title}\n\n${items.map(item => `- ${item}`).join('\n')}` : ''
  return redactSensitive([
    report.problem_summary,
    report.reason,
    bullets('진단', [
      `위험도 · ${RISK[report.risk_level]}`,
      presentation ? `진단 추정 난이도 · ${DIFFICULTY[presentation.difficulty]}` : '',
      ACTION[report.recommended_action], presentation ? MANUAL[presentation.manual_status] : '',
    ]),
    analysis.clarification?.question,
    bullets('작업 중단 조건', report.stop_conditions),
    bullets('예상 원인', report.possible_causes),
    bullets('안전 확인', report.safe_checks),
    steps ? `### 상세 수리 단계\n\n${steps}` : '',
    bullets('필요한 공구', analysis.tools.map(item => item.name)),
    bullets('필요한 부품', analysis.parts.map(item => item.name)),
    bullets('전문가 점검 안내', report.professional_checks),
    bullets('분석 한계', report.limitations),
  ].filter(Boolean).join('\n\n'))
}
