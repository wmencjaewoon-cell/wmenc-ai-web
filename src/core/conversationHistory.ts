import { chatIsIncomplete, readConversations } from './conversation'
import type { Answer, Conversation, Turn, TurnRequest } from './conversation'
import { diagnosticCodes, redactSensitive, safeErrorDetail } from './errors'
import type { AnalysisResult, ChatResult, Clarification, NearbyResult } from './types'

interface RoomRow {
  user_id: string
  id: string
  mode: Conversation['mode']
  title: string
  created_at_ms: number
}

interface EntryColumns {
  user_id: string
  id: string
  conversation_id: string
  turn_id: string
  occurred_at_ms: number
}

type Question = Pick<Turn, 'text' | 'request' | 'wasClarification'>
type NearbyUpdate = NonNullable<Answer['nearbyRefresh']> & { locationWasSelected?: true }

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

type EntryRow = EntryColumns & (
  | { kind: 'question'; answer_id: null; payload: Question }
  | { kind: 'answer'; answer_id: null; payload: Omit<Answer, 'id' | 'startedAt'> }
  | { kind: 'nearby'; answer_id: string; payload: NearbyUpdate }
)

export type HistoryRecord = { type: 'room'; row: RoomRow } | { type: 'entry'; row: EntryRow }

const PRIVATE_KEY = /(?:authorization|api_?key|password|secret|token|jwt|cookie|diagnostics|session|(?:^|_)(?:gps|latitude|longitude|coords|coordinates|location|address|home_id|house_id|user_id|test_id|target_id|guide_id|guide_key|trace|question_id|option_id|validation_failure_codes?|engine_failures?|failed_engines?|attempts|runs)$)/i
const PRIVATE_URL_PARAM = /(?:authorization|auth$|api[_-]?key|password|secret|token|jwt|signature|credential|session|^key$|^sig$|^x-(?:amz|goog)-)/i
const INTERNAL_VALUE = /(\b(?:repair_context_token|question_id|option_id)["']?\s*[:=]\s*["']?)[\w.~-]+/gi
const WEB_URL = /https?:\/\/[^\s<>"'\x60)]+/gi

function publicUrl(value: string) {
  try {
    const url = new URL(value)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password
      || url.pathname.includes('/storage/v1/object/sign/')
      || [...url.searchParams.keys()].some(key => PRIVATE_URL_PARAM.test(key))
      || redactSensitive(decodeURIComponent(value)) !== decodeURIComponent(value)) return null
    return value
  } catch {
    return null
  }
}

function savedText(value: string) {
  return redactSensitive(value.replace(WEB_URL, url => publicUrl(url) ?? '[링크 숨김]').replace(INTERNAL_VALUE, '$1[숨김]'))
}

// These objects contain public cards. Private response metadata is removed even
// if a legacy version or Core adds it inside a card.
function publicCard<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (key, field: unknown) => {
    if (PRIVATE_KEY.test(key)) return undefined
    if (typeof field !== 'string') return field
    if (/(?:^|_)(?:url|href)$/.test(key)) return publicUrl(field)
    return savedText(field)
  })) as T
}

function archivedQuestion(card: Clarification | null | undefined): Clarification | null {
  if (!card) return null
  return {
    id: 'archived', archived: true, question: savedText(card.question), photo_requested: card.photo_requested,
    options: card.options.map(({ label }, index) => ({
      id: String(index), value: '', label: savedText(label),
    })),
  }
}

function savedNearby(nearby: NearbyResult): NearbyResult {
  const { places, errors, ...details } = nearby
  return {
    ...publicCard(details),
    area: nearby.location_source === 'selected_region' && nearby.area ? savedText(nearby.area) : null,
    errors: errors.includes('auth_required') ? ['auth_required'] : [],
    // These coordinates belong to published storefronts, not the search origin.
    places: places.map(({ address, latitude, longitude, ...place }) => ({
      ...publicCard(place), address: savedText(address), latitude, longitude,
    })),
  }
}

function savedChat(result: ChatResult): ChatResult {
  const { repair_result, tools } = result
  return {
    model: savedText(result.model), done_reason: result.done_reason, completion_status: result.completion_status,
    answer: savedText(result.answer), display_answer: typeof result.display_answer === 'string'
      ? savedText(result.display_answer) : result.display_answer,
    repair_result: repair_result ? {
      ...publicCard({ ...repair_result, clarification: null }),
      clarification: archivedQuestion(repair_result.clarification),
    } : null,
    search_used: result.search_used, search_status: result.search_status, search_query: result.search_query ? savedText(result.search_query) : null,
    sources: publicCard(result.sources), image_search_used: result.image_search_used, image_search_status: result.image_search_status,
    image_queries: result.image_queries.map(savedText), images: publicCard(result.images), image_groups: publicCard(result.image_groups),
    product_search_used: result.product_search_used, product_search_status: result.product_search_status,
    product_queries: result.product_queries.map(savedText), products: publicCard(result.products), product_groups: publicCard(result.product_groups),
    merchant_search_links: result.merchant_search_links && publicCard(result.merchant_search_links),
    product_price_order: result.product_price_order,
    tools: tools ? {
      news: tools.news ? { ...publicCard(tools.news), failed_engines: [] } : tools.news,
      weather: tools.weather ? { ...publicCard(tools.weather), errors: diagnosticCodes(tools.weather.errors) } : tools.weather,
      nearby: tools.nearby ? savedNearby(tools.nearby) : tools.nearby,
      calculations: tools.calculations && publicCard(tools.calculations),
      section_order: tools.section_order,
    } : tools,
  }
}

function savedAnalysis(result: AnalysisResult): AnalysisResult {
  const presentation = result.presentation ?? result.diagnostics
  return {
    mode: result.mode, status: result.status, elapsed_seconds: result.elapsed_seconds,
    report: result.report && publicCard(result.report), clarification: archivedQuestion(result.clarification),
    presentation: presentation && { difficulty: presentation.difficulty, manual_status: presentation.manual_status },
    error: result.error ? savedError(result.error) : null,
    steps: publicCard(result.steps), tools: publicCard(result.tools), parts: publicCard(result.parts),
    images: publicCard(result.images), searches: [],
  }
}

function savedError({ code, status }: NonNullable<Answer['error']>) {
  return safeErrorDetail({ code, status })
}

export function roomRecord(userId: string, room: Conversation): HistoryRecord {
  const firstTurn = room.turns[0]
  return {
    type: 'room', row: { user_id: userId, id: room.id, mode: room.mode,
      title: savedText(room.title), created_at_ms: firstTurn?.createdAt ?? firstTurn?.answers?.[0]?.startedAt ?? room.updatedAt },
  }
}

export function questionRecord(userId: string, roomId: string, turn: Turn, startedAt: number): HistoryRecord {
  let request: TurnRequest
  let wasClarification = turn.wasClarification
  if (turn.request.mode === 'chat') {
    const { messages, options, selection } = turn.request
    const content = messages.at(-1)?.content ?? turn.text
    request = {
      mode: 'chat', messages: [{ role: 'user', content: savedText(content) }],
      options: { web_search: options.web_search, image_search: options.image_search, product_search: options.product_search },
    }
    if (selection) wasClarification = true
  } else {
    const { payload, attachments, mediaKey } = turn.request
    request = {
      mode: 'analysis', payload: {
        description: savedText(payload.description), categories: payload.categories?.map(savedText),
        symptoms: payload.symptoms?.map(savedText), include_images: payload.include_images,
      },
      attachments: attachments.map(({ name, size, type }) => ({ name: savedText(name), size, type })),
      mediaKey,
    }
    if (payload.clarification_answer) wasClarification = true
  }
  return { type: 'entry', row: { user_id: userId, id: turn.id, conversation_id: roomId, turn_id: turn.id, answer_id: null,
    occurred_at_ms: turn.createdAt ?? startedAt, kind: 'question',
    payload: { request, text: savedText(turn.text), wasClarification } } }
}

export function answerRecord(userId: string, roomId: string, turnId: string, answer: Answer): HistoryRecord {
  const status = answer.status === 'done' && chatIsIncomplete(answer.chat) ? 'incomplete' : answer.status
  return { type: 'entry', row: { user_id: userId, id: answer.id, conversation_id: roomId, turn_id: turnId, answer_id: null,
    occurred_at_ms: answer.startedAt, kind: 'answer', payload: {
      status, text: savedText(answer.text),
      elapsedSeconds: answer.elapsedSeconds, chat: answer.chat && savedChat(answer.chat),
      analysis: answer.analysis && savedAnalysis(answer.analysis), error: answer.error && savedError(answer.error),
      usedRepresentativeRegion: answer.usedRepresentativeRegion, nearbyLocationWasSelected: answer.nearbyLocationWasSelected,
      nearbyRefresh: answer.nearbyRefresh && {
        result: savedNearby(answer.nearbyRefresh.result), usedRepresentativeRegion: answer.nearbyRefresh.usedRepresentativeRegion,
      },
    } } }
}

export function nearbyRecord(userId: string, roomId: string, turnId: string, answerId: string, id: string, time: number,
  payload: NearbyUpdate): HistoryRecord {
  return { type: 'entry', row: { user_id: userId, id, conversation_id: roomId, turn_id: turnId, answer_id: answerId,
    occurred_at_ms: time, kind: 'nearby', payload: {
      result: savedNearby(payload.result), usedRepresentativeRegion: payload.usedRepresentativeRegion,
      locationWasSelected: payload.locationWasSelected,
    } } }
}

export function legacyHistory(userId: string): HistoryRecord[] {
  return readConversations(`wm-ai-conversations-v1:${userId}`).flatMap(room => {
    if (!room || !UUID.test(room.id) || typeof room.title !== 'string' || !['chat', 'analysis'].includes(room.mode)
      || !isTime(room.updatedAt) || !Array.isArray(room.turns)) return []
    const records: HistoryRecord[] = []
    let createdAt: number | undefined
    let time = 0
    for (const turn of room.turns) {
      if (!turn || !UUID.test(turn.id) || turn.request?.mode !== room.mode || !Array.isArray(turn.answers)) continue
      const startedAt = turn.answers[0]?.startedAt
      time = Math.max(time + 1, isTime(startedAt) ? startedAt : room.updatedAt)
      try {
        records.push(questionRecord(userId, room.id, { ...turn, createdAt: time }, time))
        createdAt ??= time
      } catch {
        // An unreadable legacy record is left in the original localStorage.
        continue
      }
      for (const answer of turn.answers) {
        if (!answer || !UUID.test(answer.id) || answer.id === turn.id || !isTime(answer.startedAt)
          || !['done', 'incomplete', 'failed', 'cancelled'].includes(answer.status)) continue
        try {
          records.push(answerRecord(userId, room.id, turn.id, answer))
        } catch {
          // Continue importing independent attempts.
        }
      }
    }
    return [roomRecord(userId, { ...room, turns: [], updatedAt: createdAt ?? room.updatedAt }), ...records]
  })
}

function isTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function recordKey(record: HistoryRecord) {
  return `${record.type}:${record.row.id}`
}

export function latestNearby(answer: Answer, update: NearbyUpdate, time: number, id: string): Answer {
  if (answer.nearbyRefreshAt !== undefined && (answer.nearbyRefreshAt > time
    || (answer.nearbyRefreshAt === time && (answer.nearbyRefreshId ?? '') >= id))) return answer
  return {
    ...answer, nearbyRefresh: { result: update.result, usedRepresentativeRegion: update.usedRepresentativeRegion },
    nearbyLocationWasSelected: update.locationWasSelected || answer.nearbyLocationWasSelected,
    nearbyRefreshAt: time, nearbyRefreshId: id,
  }
}

export function mergeHistory(current: Conversation[], records: HistoryRecord[]): Conversation[] {
  const rooms = new Map(current.map(room => [room.id, room]))
  const entries = new Map<string, EntryRow[]>()
  for (const record of records) {
    if (record.type === 'room') {
      const { id, mode, title, created_at_ms } = record.row
      if (!rooms.has(id)) rooms.set(id, { id, mode, title, updatedAt: created_at_ms, turns: [] })
    } else {
      const entry = record.row
      const list = entries.get(entry.conversation_id) ?? []
      list.push(entry)
      entries.set(entry.conversation_id, list)
    }
  }
  for (const [roomId, list] of entries) {
    const room = rooms.get(roomId)
    if (!room) continue
    const turns = new Map(room.turns.map(turn => [turn.id, { ...turn, answers: [...turn.answers] }]))
    let updatedAt = room.updatedAt
    for (const row of list) {
      if (row.kind !== 'question' || turns.has(row.turn_id) || row.payload.request.mode !== room.mode) continue
      turns.set(row.turn_id, { ...row.payload, id: row.turn_id, createdAt: row.occurred_at_ms, answers: [] })
      updatedAt = Math.max(updatedAt, row.occurred_at_ms)
    }
    for (const row of list) {
      if (row.kind !== 'answer') continue
      const turn = turns.get(row.turn_id)
      if (!turn || turn.answers.some(answer => answer.id === row.id)) continue
      turn.answers.push({ ...row.payload, id: row.id, startedAt: row.occurred_at_ms })
      updatedAt = Math.max(updatedAt, row.occurred_at_ms)
    }
    for (const row of list) {
      if (row.kind !== 'nearby') continue
      const turn = turns.get(row.turn_id)
      const answer = turn?.answers.find(candidate => candidate.id === row.answer_id)
      if (turn && answer) turn.answers = turn.answers.map(item => item === answer
        ? latestNearby(answer, row.payload, row.occurred_at_ms, row.id) : item)
    }
    for (const turn of turns.values()) turn.answers.sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id))
    const ordered = [...turns.values()].sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id))
    rooms.set(roomId, { ...room, turns: ordered, updatedAt })
  }
  return [...rooms.values()].sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))
}

