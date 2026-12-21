import { AlertTriangle, Check, Copy, GitCompareArrows, LoaderCircle, Paperclip, RotateCcw, Terminal } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { canRetryTurn } from '../core/conversation'
import type { Answer, Conversation, Turn } from '../core/conversation'
import { redactSensitive, userErrorMessage } from '../core/errors'
import type { ApiErrorDetail, Clarification, ClarificationSelection } from '../core/types'
import { ChatDetails, ChatRepairSafety, SpecialistReport } from './RepairReport'
import { AnswerMarkdown } from './AnswerMarkdown'
import { incompleteReason, presentChat } from './chatPresentation'
import { answerText } from './presentation'
import { BrandMark } from './Shell'

interface ThreadActions {
  busy: boolean
  streamText: string
  onRetry: (turn: Turn) => void
  onDeveloper: (turn: Turn) => void
  onSelect: (turn: Turn, card: Clarification, selection: ClarificationSelection, label: string) => void
  onProduct: (query: string) => void
  onNearby: () => void
  onLocation: () => void
  onExpandNearby: (turn: Turn, answer: Answer, radius: number) => void
  expandingId?: string
  nearbyError?: { answerId: string; detail: ApiErrorDetail }
}

export function ConversationThread({ conversation, ...actions }: ThreadActions & { conversation: Conversation }) {
  const scroll = useRef<HTMLDivElement>(null)
  const follow = useRef(true)

  useEffect(() => {
    const area = scroll.current
    if (area) area.scrollTop = area.scrollHeight
    follow.current = true
  }, [conversation.turns.length])

  useEffect(() => {
    const area = scroll.current
    if (area && actions.streamText && follow.current) area.scrollTop = area.scrollHeight
  }, [actions.streamText])

  const selected = new Map(conversation.turns.flatMap(turn => {
    const choice = turn.request.mode === 'chat' ? turn.request.selection : turn.request.payload.clarification_answer
    return choice && turn.answers.some(answer => answer.status === 'running' || answer.status === 'done')
      ? [[choice.question_id, choice.option_id] as const] : []
  }))
  const lastRequest = conversation.turns.at(-1)?.request
  const recentSelectionId = lastRequest?.mode === 'chat' ? lastRequest.selection?.question_id : undefined
  return <div className="content-scroll thread-scroll" ref={scroll} onScroll={event => {
    const area = event.currentTarget
    follow.current = area.scrollHeight - area.clientHeight - area.scrollTop < 160
  }}>
    <div className="page-width message-thread">
      {conversation.turns.map((turn, index) => {
        const answer = turn.answers.findLast(item => item.status === 'running') ?? turn.answers.at(-1)
        return <article className="turn" key={turn.id}>
          <div className="user-message">
            <p>{redactSensitive(turn.text)}</p>
            {turn.request.mode === 'analysis' && turn.request.attachments.length > 0 && <div className="user-attachments">
              {turn.request.attachments.map((file, index) => <span key={index}><Paperclip size={13} />{file.name}</span>)}
            </div>}
          </div>
          {answer && <Reply key={answer.id} answer={answer} turn={turn}
            selected={selected} isLast={index === conversation.turns.length - 1} recentSelectionId={recentSelectionId} {...actions} />}
          {!answer && <div className="assistant-message">
            <p className="inline-notice">이 질문의 답변 기록이 아직 없습니다.</p>
            {canRetryTurn(turn) && <button type="button" className="text-button" disabled={actions.busy}
              onClick={() => actions.onRetry(turn)}><RotateCcw size={15} />다시 질문하기</button>}
          </div>}
        </article>
      })}
    </div>
  </div>
}

function Reply({ answer, turn, busy, streamText, isLast, recentSelectionId, selected, onRetry, onDeveloper, onSelect,
  onProduct, onNearby, onLocation, onExpandNearby, expandingId, nearbyError }: ThreadActions & {
  answer: Answer; turn: Turn; isLast: boolean; recentSelectionId?: string; selected: Map<string, string>
}) {
  const [copied, setCopied] = useState<'idle' | 'copied' | 'error'>('idle')
  const running = answer.status === 'running'
  const presentation = useMemo(() => answer.chat && presentChat(answer.chat), [answer.chat])
  const body = running ? streamText : presentation?.markdown ?? answer.text
  const card = answer.analysis?.clarification ?? answer.chat?.repair_result?.clarification
  const chosen = card ? selected.get(card.id) : undefined
  const choiceProps = {
    selected: chosen,
    disabled: busy || Boolean(chosen),
    onSelect: card && !card.archived && (isLast || turn.request.mode === 'analysis' || card.id === recentSelectionId)
      ? (id: string, label: string) => onSelect(turn, card, { question_id: card.id, option_id: id }, label)
      : undefined,
  }
  const copy = answerText(answer)
  return <div className="assistant-message">
    <div className="assistant-heading"><BrandMark /><strong>WM AI</strong>{turn.request.mode === 'analysis' && <span>전문 A/S</span>}</div>
    <div className="assistant-body">
      {answer.status === 'incomplete' && <div className="incomplete-notice" role="status">
        <AlertTriangle size={16} aria-hidden="true" /><span><strong>부분 응답</strong> · {incompleteReason(answer.chat?.done_reason)}</span>
      </div>}
      {answer.chat && <ChatRepairSafety repair={answer.chat.repair_result} markdown={body} />}
      {body && <AnswerMarkdown text={body} />}
      {running && <div className="waiting" role="status"><LoaderCircle size={17} className="spin" />
        {turn.request.mode === 'analysis' ? '증상과 상세 안내를 검증하고 있습니다…'
          : body ? '답변 작성 중…' : '답변을 준비하고 있습니다…'}
      </div>}
      {answer.status === 'cancelled' && <p className="inline-notice">요청을 중지했습니다.</p>}
      {answer.status === 'failed' && <p className="inline-notice error-text" role="alert">
        {userErrorMessage(answer.error, turn.request.mode)}
      </p>}
      {answer.analysis && <SpecialistReport result={answer.analysis} photoKey={answer.id} {...choiceProps} onProduct={onProduct} onNearby={onNearby} />}
      {answer.chat && <ChatDetails result={answer.chat} photoKey={answer.id} newsSummaries={presentation?.newsSummaries} onLocation={onLocation}
        markdown={body} nearby={answer.nearbyRefresh?.result ?? answer.chat.tools?.nearby}
        usedRepresentativeRegion={answer.nearbyRefresh ? answer.nearbyRefresh.usedRepresentativeRegion : answer.usedRepresentativeRegion}
        nearbyActions={{ onExpand: radius => onExpandNearby(turn, answer, radius), busy, expanding: expandingId === answer.id,
          error: nearbyError?.answerId === answer.id ? nearbyError.detail : undefined }} {...choiceProps} />}
      {!running && <div className="reply-actions">
        {copy && <button type="button" className="text-button" onClick={async () => {
          try {
            await navigator.clipboard.writeText(copy)
            setCopied('copied')
          } catch {
            setCopied('error')
          }
        }} aria-label="답변 복사">
          {copied === 'copied' ? <Check size={15} /> : <Copy size={15} />}
          {copied === 'copied' ? '복사 완료' : copied === 'error' ? '복사 재시도' : '복사'}
        </button>}
        {canRetryTurn(turn) && <button type="button" className="text-button" onClick={() => onRetry(turn)} disabled={busy}><RotateCcw size={15} />다시 질문하기</button>}
        <button type="button" className="text-button" onClick={() => onDeveloper(turn)}>
          {turn.answers.length > 1 ? <><GitCompareArrows size={15} />{turn.answers.length}회 비교</> : <><Terminal size={15} />테스트 정보</>}
        </button>
      </div>}
    </div>
  </div>
}
