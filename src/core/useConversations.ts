import { useCallback, useEffect, useRef, useState } from 'react'
import { errorDetail } from './client'
import type { CoreClient } from './client'
import { redactSensitive } from './errors'
import { chatIsIncomplete } from './conversation'
import type { Answer, Conversation, Turn } from './conversation'
import { answerRecord, latestNearby, legacyHistory, mergeHistory, nearbyRecord, questionRecord, roomRecord } from './conversationHistory'
import type { HistoryRecord } from './conversationHistory'
import { useHistorySync } from './useHistorySync'
import type { ApiErrorDetail, NearbyResult, SearchLocationChoice } from './types'

interface ActiveRun {
  controller: AbortController
  conversationId: string
  answerId: string
  kind: 'reply' | 'nearby'
}

interface RepairContext {
  token: string
  userTurns: string[]
}

function representativeRegionUsed(nearby: NearbyResult | null | undefined, choice?: SearchLocationChoice): true | undefined {
  return choice?.representativeRegion && nearby?.location_source === 'selected_region'
    && nearby.area === choice.representativeRegion ? true : undefined
}

export function useConversations(core: CoreClient, userId: string) {
  const [legacy] = useState(() => legacyHistory(userId))
  const [conversations, setConversations] = useState(() => mergeHistory([], legacy))
  const restore = useCallback((records: HistoryRecord[]) => setConversations(list => mergeHistory(list, records)), [])
  const history = useHistorySync(userId, legacy, restore)
  const [active, setActive] = useState<ActiveRun | null>(null)
  const [streamText, setStreamText] = useState('')
  const [nearbyError, setNearbyError] = useState<{ answerId: string; detail: ApiErrorDetail }>()
  const activeRef = useRef<ActiveRun | null>(null)
  const repairContexts = useRef(new Map<string, RepairContext>())

  useEffect(() => {
    const contexts = repairContexts.current
    return () => {
      activeRef.current?.controller.abort()
      activeRef.current = null
      contexts.clear()
    }
  }, [])

  function run(conversation: Conversation, turn: Turn, files: File[] = [], searchLocation?: SearchLocationChoice) {
    if (activeRef.current) return
    const startedAt = Math.max(Date.now(), (conversation.turns.at(-1)?.createdAt ?? 0) + 1,
      (turn.answers.at(-1)?.startedAt ?? 0) + 1)
    const createdAt = turn.createdAt ?? startedAt
    const pending: Answer = {
      id: crypto.randomUUID(), startedAt, status: 'running', text: '',
    }
    const work: ActiveRun = { controller: new AbortController(), conversationId: conversation.id, answerId: pending.id, kind: 'reply' }
    activeRef.current = work
    setActive(work)
    setStreamText('')
    setConversations(list => {
      const current = list.find(item => item.id === conversation.id) ?? conversation
      const turns = current.turns.some(item => item.id === turn.id)
        ? current.turns.map(item => item.id === turn.id ? { ...item, request: turn.request, answers: [...item.answers, pending] } : item)
        : [...current.turns, { ...turn, createdAt, answers: [pending] }]
      return [
        { ...current, updatedAt: Math.max(current.updatedAt, pending.startedAt), turns },
        ...list.filter(item => item.id !== current.id),
      ]
    })
    if (!conversation.turns.some(entry => entry.id === turn.id)) {
      void history.save([
        ...(!conversation.turns.length ? [roomRecord(userId, { ...conversation, updatedAt: createdAt })] : []),
        questionRecord(userId, conversation.id, turn, createdAt),
      ])
    }
    void complete()

    async function complete() {
      const { signal } = work.controller
      let answer = pending
      let text = ''
      const started = performance.now()
      try {
        if (turn.request.mode === 'chat') {
          const { messages, options, selection } = turn.request
          const userTurns = messages.filter(message => message.role === 'user').map(message => message.content)
          const context = repairContexts.current.get(conversation.id)
          // Core binds the token to the exact preceding user turns, including the prior request.
          const tokenMatches = context?.userTurns.length === userTurns.length - 1
            && context.userTurns.every((message, index) => message === userTurns[index])
          const { repair_context_token, ...result } = await core.chat(messages, options, selection, {
            conversation_id: conversation.id,
            repair_context_token: tokenMatches ? context.token : undefined,
          }, signal, delta => {
            text += delta
            if (!signal.aborted) setStreamText(text)
          }, searchLocation?.payload)
          if (activeRef.current === work && !signal.aborted) {
            if (typeof repair_context_token === 'string' && repair_context_token) {
              repairContexts.current.set(conversation.id, { token: repair_context_token, userTurns })
            } else {
              repairContexts.current.delete(conversation.id)
            }
          }
          const safeText = redactSensitive(result.answer)
          const display = typeof result.display_answer === 'string' ? redactSensitive(result.display_answer) : result.display_answer
          answer = {
            ...pending, status: chatIsIncomplete(result) ? 'incomplete' : 'done', text: safeText,
            chat: { ...result, answer: safeText, display_answer: display },
          }
          answer.usedRepresentativeRegion = representativeRegionUsed(result.tools?.nearby, searchLocation)
          if (searchLocation && result.tools?.nearby) answer.nearbyLocationWasSelected = true
        } else {
          const result = await core.analyze(turn.request.payload, files, signal)
          answer = {
            ...pending, status: result.status === 'failed' ? 'failed' : 'done', analysis: result,
            error: result.error ?? undefined,
          }
        }
      } catch (error) {
        answer = signal.aborted
          ? { ...pending, status: 'cancelled', text: redactSensitive(text) }
          : { ...pending, status: 'failed', text: redactSensitive(text), error: errorDetail(error) }
      }
      if (activeRef.current !== work) return
      if (signal.aborted && turn.request.mode === 'chat') repairContexts.current.delete(conversation.id)
      if (signal.aborted && (answer.status === 'done' || answer.status === 'incomplete')) {
        answer = { ...pending, status: 'cancelled', text: redactSensitive(text) }
      }
      answer = { ...answer, elapsedSeconds: (performance.now() - started) / 1000 }
      void history.save([answerRecord(userId, conversation.id, turn.id, answer)])
      setConversations(list => list.map(item => item.id === conversation.id ? {
        ...item,
        turns: item.turns.map(entry => entry.id === turn.id ? {
          ...entry,
          answers: entry.answers.map(candidate => candidate.id === answer.id ? answer : candidate),
        } : entry),
      } : item))
      activeRef.current = null
      setActive(null)
      setStreamText('')
    }
  }

  async function expandNearby(conversationId: string, turnId: string, answerId: string, query: string, radius: number, location?: SearchLocationChoice) {
    if (activeRef.current) return
    const work: ActiveRun = { controller: new AbortController(), conversationId, answerId, kind: 'nearby' }
    const { signal } = work.controller
    activeRef.current = work
    setActive(work)
    setNearbyError(undefined)
    try {
      const result = await core.searchNearby(query, radius, location?.payload, signal)
      if (signal.aborted) return
      const update = { result, usedRepresentativeRegion: representativeRegionUsed(result, location), locationWasSelected: location ? true as const : undefined }
      const time = Date.now()
      const id = crypto.randomUUID()
      void history.save([nearbyRecord(userId, conversationId, turnId, answerId, id, time, update)])
      setConversations(list => list.map(conversation => conversation.id === conversationId ? {
        ...conversation,
        turns: conversation.turns.map(turn => turn.id === turnId ? {
          ...turn,
          answers: turn.answers.map(answer => answer.id === answerId ? latestNearby(answer, update, time, id) : answer),
        } : turn),
      } : conversation))
    } catch (error) {
      if (!signal.aborted) setNearbyError({ answerId, detail: errorDetail(error) })
    } finally {
      if (activeRef.current === work) {
        activeRef.current = null
        setActive(null)
      }
    }
  }

  return { conversations, active, streamText, historyStatus: history.status, retryHistory: history.retry,
    nearbyError, run, expandNearby, stop: () => activeRef.current?.controller.abort() }
}
