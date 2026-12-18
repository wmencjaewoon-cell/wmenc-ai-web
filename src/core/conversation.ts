import type {
  AnalysisRequest, AnalysisResult, ApiErrorDetail, ChatMessage, ChatOptions, ChatResponse, ChatResult, ClarificationSelection, NearbyResult,
} from './types'
import { safeErrorDetail } from './errors'

export type ChatMode = 'chat' | 'analysis'
export type View = ChatMode | 'search'

export interface Attachment {
  name: string
  size: number
  type: string
}

export type TurnRequest =
  | { mode: 'chat'; messages: ChatMessage[]; options: ChatOptions; selection?: ClarificationSelection }
  | { mode: 'analysis'; payload: AnalysisRequest; attachments: Attachment[]; mediaKey: string }

export interface Answer {
  id: string
  startedAt: number
  elapsedSeconds?: number
  status: 'running' | 'done' | 'incomplete' | 'failed' | 'cancelled'
  text: string
  chat?: ChatResult
  analysis?: AnalysisResult
  error?: ApiErrorDetail
  usedRepresentativeRegion?: true
  nearbyLocationWasSelected?: true
  nearbyRefresh?: { result: NearbyResult; usedRepresentativeRegion?: true }
}

export interface Turn {
  id: string
  text: string
  request: TurnRequest
  answers: Answer[]
}

export interface Conversation {
  id: string
  mode: ChatMode
  title: string
  updatedAt: number
  turns: Turn[]
}

export const DEFAULT_CHAT_OPTIONS: ChatOptions = { web_search: 'auto', image_search: 'auto', product_search: 'auto' }

export function chatIsIncomplete(chat?: ChatResult) {
  return Boolean(chat && (chat.completion_status === 'incomplete' || chat.done_reason === 'repetition' || chat.done_reason === 'length'))
}

export function withoutPrivateChatFields(answer: Answer): Answer {
  const chat: ChatResponse | undefined = answer.chat
  if (!chat || !('repair_context_token' in chat || chat.diagnostics)) return answer
  const savedChat = { ...chat }
  delete savedChat.diagnostics
  delete savedChat.repair_context_token
  return { ...answer, chat: savedChat }
}

export function readConversations(key: string): Conversation[] {
  try {
    const value: Conversation[] = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(value)) return []
    return value.map(conversation => ({
      ...conversation,
      turns: conversation.turns.map(turn => ({
        ...turn,
        answers: turn.answers.map(entry => {
          const saved = withoutPrivateChatFields(entry)
          const answer = saved.error || saved.analysis?.error ? {
            ...saved,
            error: saved.error ? safeErrorDetail(saved.error) : undefined,
            analysis: saved.analysis?.error ? { ...saved.analysis, error: safeErrorDetail(saved.analysis.error) } : saved.analysis,
          } : saved
          if (answer.status === 'running') return { ...answer, status: 'cancelled' }
          if (answer.status === 'done' && chatIsIncomplete(answer.chat)) return { ...answer, status: 'incomplete' }
          return answer
        }),
      })),
    }))
  } catch {
    return []
  }
}

export function previousMessages(turns: Turn[]): ChatMessage[] {
  return turns.flatMap(turn => {
    if (turn.request.mode !== 'chat') return []
    const user = turn.request.messages.at(-1)
    const answer = turn.answers.findLast(candidate => candidate.status === 'done' && !chatIsIncomplete(candidate.chat) && candidate.text.trim())
    if (!user || (turn.request.selection && !answer)) return []
    if (!answer) return [user]
    return [user, { role: 'assistant', content: answer.text }]
  })
}

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  heic: 'image/heic', heif: 'image/heif', mp4: 'video/mp4', mov: 'video/quicktime',
  webm: 'video/webm', m4v: 'video/x-m4v',
}
const SUPPORTED_MIME = new Set(Object.values(MIME_BY_EXTENSION))
export const ACCEPT_MEDIA = [...SUPPORTED_MIME, ...Object.keys(MIME_BY_EXTENSION).map(extension => `.${extension}`)].join(',')

export function normalizeMedia(files: File[]) {
  return files.map(file => {
    if (SUPPORTED_MIME.has(file.type)) return file
    const type = MIME_BY_EXTENSION[file.name.split('.').at(-1)?.toLowerCase() ?? '']
    return type ? new File([file], file.name, { type, lastModified: file.lastModified }) : file
  })
}

export function mediaError(files: File[]) {
  if (files.some(file => !SUPPORTED_MIME.has(file.type))) return '지원하는 사진 또는 동영상 형식을 선택해 주세요.'
  const videos = files.filter(file => file.type.startsWith('video/'))
  if (videos.length > 1 || files.length - videos.length > 5) return '사진은 최대 5장, 동영상은 최대 1개 첨부할 수 있습니다.'
  if (files.some(file => file.size === 0 || file.size > (file.type.startsWith('video/') ? 30 : 10) * 1024 * 1024)) {
    return '사진은 10MB 이하, 동영상은 30MB 이하의 파일을 첨부해 주세요.'
  }
  return null
}

export function matchAttachments(expected: Attachment[], provided: File[]) {
  if (expected.length !== provided.length) return null
  const pending = [...provided]
  const ordered: File[] = []
  for (const attachment of expected) {
    const index = pending.findIndex(file => file.name === attachment.name && file.size === attachment.size && file.type === attachment.type)
    if (index < 0) return null
    ordered.push(pending.splice(index, 1)[0])
  }
  return ordered
}
