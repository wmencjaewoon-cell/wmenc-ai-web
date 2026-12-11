import type { ApiErrorDetail } from './types'

const SECRET_VALUE = /\b(?:eyJ[\w-]+\.[\w-]+\.[\w-]+|sb_(?:secret|publishable)_[\w-]{8,}|sk-[\w-]{12,}|AIza[\w-]{20,})\b/g
const LABELED_SECRET = /(\b(?:authorization|(?:[\w-]+[_-])?api[-_ ]?key|appkey|(?:access[-_ ]?|refresh[-_ ]?)?token|(?:[\w-]+[_-])?service[-_ ]?role[-_ ]?key|(?:[\w-]+[_-])?secret|jwt)\b["']?\s*[:=]\s*["']?(?:bearer\s+)?)[\w.~/+-]{8,}/gi
const BEARER = /(\bBearer\s+)[\w.~/+-]{8,}/gi
const COORDINATE = /((?:\b(?:latitude|longitude|lat|lng|lon)\b|위도|경도)["']?\s*[:=]?\s*)[+-]?\d{1,3}(?:\.\d+)?(?![\w.])/gi
const COORDINATE_PAIR = /(?<![\w.])[+-]?\d{1,3}\.\d{4,}\s*,\s*[+-]?\d{1,3}\.\d{4,}(?![\w.])/g

export function redactSensitive(text: string) {
  return text
    .replace(LABELED_SECRET, '$1[숨김]').replace(BEARER, '$1[숨김]').replace(SECRET_VALUE, '[숨김]')
    .replace(COORDINATE, '$1[숨김]').replace(COORDINATE_PAIR, '[숨김]')
}

export function diagnosticLabel(value: unknown) {
  if (typeof value !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N}_.:+ -]{0,79}$/u.test(value)) return undefined
  if (redactSensitive(value) !== value || /[0-9a-f]{24,}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i.test(value)) return undefined
  return value
}

export function diagnosticCodes(values: unknown[]) {
  return [...new Set(values.flatMap(value => {
    const label = diagnosticLabel(value)
    return label && /^[a-z0-9][a-z0-9_.-]*$/i.test(label) ? [label] : []
  }))]
}

const MESSAGES: Record<string, string> = {
  auth_required: '로그인 후 다시 시도해 주세요.',
  invalid_access_token: '로그인 세션을 확인하지 못했습니다. 다시 로그인해 주세요.',
  expired_access_token: '로그인 시간이 만료되었습니다. 다시 로그인해 주세요.',
  web_test_forbidden: '승인된 테스트 계정으로 로그인해 주세요.',
  account_access_denied: '이 계정으로 접속할 수 없습니다. 계정 상태를 확인해 주세요.',
  auth_user_not_allowed: '인테리어마켓 계정으로 로그인해 주세요.',
  web_test_disabled: '현재 서비스를 이용할 수 없습니다. 잠시 후 다시 시도해 주세요.',
  core_unreachable: '서버에 연결할 수 없습니다. 연결을 확인하고 다시 시도해 주세요.',
  stream_interrupted: '답변을 받는 중 연결이 끊겼습니다. 다시 질문해 주세요.',
  invalid_input: '입력한 내용을 확인하고 다시 시도해 주세요.',
  invalid_id: 'Market 분석 ID와 집 ID를 UUID 형식으로 입력해 주세요.',
  invalid_clarification_answer: '추가 질문이 만료되었거나 입력이 달라졌습니다. 처음 질문을 다시 실행해 주세요.',
  as_media_count: '사진은 최대 5장, 동영상은 최대 1개 첨부할 수 있습니다.',
  as_media_size: '사진은 각 10MB 이하, 동영상은 30MB 이하로 첨부해 주세요.',
  as_media_type: '지원하는 사진 또는 동영상 형식을 선택해 주세요.',
  as_video_duration: '60초 이하의 동영상을 첨부해 주세요.',
  nearby_analysis_or_home_unavailable: '본인의 완료된 Market 분석과 그 분석에 사용한 집을 확인해 주세요.',
  web_search_blocked: '공개 검색에 사용할 수 있는 용어로 다시 검색해 주세요.',
}

const RETRY: Record<'chat' | 'analysis' | 'search' | 'nearby' | 'connection', string> = {
  chat: '답변을 완료하지 못했습니다. 잠시 후 다시 질문해 주세요.',
  analysis: '분석을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.',
  search: '검색을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.',
  nearby: '주변 업체를 조회하지 못했습니다. 잠시 후 다시 시도해 주세요.',
  connection: '서버 연결을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.',
}

export function userErrorMessage(error: ApiErrorDetail | undefined, action: keyof typeof RETRY) {
  const code = error?.code ?? ''
  if (Object.hasOwn(MESSAGES, code)) return MESSAGES[code]
  if (error?.status === 401) return MESSAGES.auth_required
  if (code === 'chat_busy' || error?.status === 429) return '서버가 다른 요청을 처리 중입니다. 잠시 후 다시 시도해 주세요.'
  if (code.endsWith('_timeout') || error?.status === 504 || error?.status === 524) {
    return '응답이 오래 걸리고 있습니다. 잠시 후 다시 시도해 주세요.'
  }
  return RETRY[action]
}

export function safeErrorDetail(detail: Partial<ApiErrorDetail>): ApiErrorDetail {
  const [code = 'request_failed'] = diagnosticCodes([detail.code])
  const status = typeof detail.status === 'number' && Number.isInteger(detail.status) && detail.status >= 400 && detail.status <= 599
    ? detail.status : undefined
  const validationCodes = diagnosticCodes(Array.isArray(detail.validationCodes) ? detail.validationCodes : [])
  const safe = { code, status, validationCodes: validationCodes.length ? validationCodes : undefined, message: '' }
  return { ...safe, message: userErrorMessage(safe, 'connection') }
}
