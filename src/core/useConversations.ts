import { useEffect, useRef, useState } from 'react'
import { errorDetail } from './client'
import type { CoreClient } from './client'
import { redactSensitive } from './errors'
import { chatIsIncomplete, readConversations } from './conversation'
import type { Answer, Conversation, Turn } from './conversation'
import type { SearchLocationChoice } from './types'

interface ActiveRun {
  controller: AbortController
  conversationId: string
  answerId: string
}

export function useConversations(core: CoreClient, userId: string) {
  const key = `wm-ai-conversations-v1:${userId}`
  const [conversations, setConversations] = useState(() => readConversations(key))
  const [active, setActive] = useState<ActiveRun | null>(null)
  const [streamText, setStreamText] = useState('')
  const [storageError, setStorageError] = useState(false)
  const activeRef = useRef<ActiveRun | null>(null)

  useEffect(() => () => {
    activeRef.current?.controller.abort()
    activeRef.current = null
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(conversations))
    } catch {
      queueMicrotask(() => setStorageError(true))
    }
  }, [conversations, key])

  function run(conversation: Conversation, turn: Turn, files: File[] = [], searchLocation?: SearchLocationChoice) {
    if (activeRef.current) return
    const pending: Answer = {
      id: crypto.randomUUID(), startedAt: Date.now(), status: 'running', text: '',
    }
    const work = { controller: new AbortController(), conversationId: conversation.id, answerId: pending.id }
    activeRef.current = work
    setActive(work)
    setStreamText('')
    setConversations(list => {
      const current = list.find(item => item.id === conversation.id) ?? conversation
      const turns = current.turns.some(item => item.id === turn.id)
        ? current.turns.map(item => item.id === turn.id ? { ...item, answers: [...item.answers, pending] } : item)
        : [...current.turns, { ...turn, answers: [pending] }]
      return [
        { ...current, updatedAt: pending.startedAt, turns },
        ...list.filter(item => item.id !== current.id),
      ]
    })
    void complete()

    async function complete() {
      const { signal } = work.controller
      let answer = pending
      let text = ''
      const started = performance.now()
      try {
        if (turn.request.mode === 'chat') {
          const { messages, options, selection } = turn.request
          const result = await core.chat(messages, options, selection, signal, delta => {
            text += delta
            if (!signal.aborted) setStreamText(text)
          }, searchLocation?.payload)
          const safeText = redactSensitive(result.answer)
          const display = typeof result.display_answer === 'string' ? redactSensitive(result.display_answer) : result.display_answer
          answer = {
            ...pending, status: chatIsIncomplete(result) ? 'incomplete' : 'done', text: safeText,
            chat: { ...result, answer: safeText, display_answer: display },
          }
          const nearby = result.tools?.nearby
          if (searchLocation?.representativeRegion && nearby?.location_source === 'selected_region'
            && nearby.area === searchLocation.representativeRegion) {
            answer.usedRepresentativeRegion = true
          }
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
      if (signal.aborted && (answer.status === 'done' || answer.status === 'incomplete')) {
        answer = { ...pending, status: 'cancelled', text: redactSensitive(text) }
      }
      answer = { ...answer, elapsedSeconds: (performance.now() - started) / 1000 }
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

  return { conversations, active, streamText, storageError, run, stop: () => activeRef.current?.controller.abort() }
}
