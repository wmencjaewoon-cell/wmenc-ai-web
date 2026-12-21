import { useEffect, useRef, useState } from 'react'
import { recordKey } from './conversationHistory'
import type { HistoryRecord } from './conversationHistory'
import { readCloud, readJournal, uploadCloud, writeJournal } from './historyStorage'

export function useHistorySync(userId: string, legacy: HistoryRecord[], onRecords: (records: HistoryRecord[]) => void) {
  const [status, setStatus] = useState({ loading: true, localError: false, remoteError: false })
  const memory = useRef(new Map<string, HistoryRecord>())
  const synced = useRef(new Set<string>())
  const trigger = useRef<() => void>(() => {})

  useEffect(() => {
    const lifetime = new AbortController()
    let timer: number | undefined
    let running = false
    let requested = false
    const delivered = new Set(legacy.map(recordKey))

    function schedule() {
      if (lifetime.signal.aborted) return
      requested = true
      if (!running && timer === undefined) timer = window.setTimeout(() => void sync(), 250)
    }

    function show(records: HistoryRecord[]) {
      if (!records.some(record => !delivered.has(recordKey(record)))) return
      for (const record of records) delivered.add(recordKey(record))
      onRecords(records)
    }

    async function flushMemory() {
      const records = [...memory.current.values()]
      await writeJournal(records)
      for (const record of records) {
        const key = recordKey(record)
        if (memory.current.get(key) === record) memory.current.delete(key)
      }
    }

    async function sync() {
      timer = undefined
      running = true
      requested = false
      const local = new Map(legacy.map(record => [recordKey(record), record]))
      let localError = false
      let remoteError = false
      try {
        try {
          for (const record of await readJournal(userId)) local.set(recordKey(record), record)
        } catch {
          localError = true
        }
        if (lifetime.signal.aborted) return
        for (const [key, record] of memory.current) local.set(key, record)
        show([...local.values()])
        try {
          await flushMemory()
        } catch {
          localError = true
        }

        const attempt = new AbortController()
        const abort = () => attempt.abort()
        const deadline = window.setTimeout(abort, 30_000)
        lifetime.signal.addEventListener('abort', abort, { once: true })
        if (lifetime.signal.aborted) abort()
        try {
          const cloud = await readCloud(userId, attempt.signal)
          if (lifetime.signal.aborted) return
          const additions = cloud.filter(record => !local.has(recordKey(record)))
          for (const record of cloud) synced.current.add(recordKey(record))
          for (const record of additions) local.set(recordKey(record), record)
          show([...local.values()])
          try {
            await writeJournal(additions)
          } catch {
            localError = true
            for (const record of additions) memory.current.set(recordKey(record), record)
          }
          const pending = [...local.values()].filter(record => !synced.current.has(recordKey(record)))
          await uploadCloud(userId, pending, attempt.signal)
          for (const record of pending) synced.current.add(recordKey(record))
        } catch {
          remoteError = true
        } finally {
          window.clearTimeout(deadline)
          lifetime.signal.removeEventListener('abort', abort)
        }
      } finally {
        running = false
        if (!lifetime.signal.aborted) {
          setStatus({ loading: false, localError, remoteError })
          if (requested) schedule()
        }
      }
    }

    function refreshVisible() {
      if (document.visibilityState === 'visible') schedule()
    }

    trigger.current = schedule
    void sync()
    window.addEventListener('online', schedule)
    window.addEventListener('focus', schedule)
    document.addEventListener('visibilitychange', refreshVisible)
    const interval = window.setInterval(refreshVisible, 45_000)
    return () => {
      lifetime.abort()
      trigger.current = () => {}
      window.clearTimeout(timer)
      window.clearInterval(interval)
      window.removeEventListener('online', schedule)
      window.removeEventListener('focus', schedule)
      document.removeEventListener('visibilitychange', refreshVisible)
    }
  }, [legacy, onRecords, userId])

  async function save(records: HistoryRecord[]) {
    for (const record of records) memory.current.set(recordKey(record), record)
    trigger.current()
    try {
      await writeJournal(records)
      for (const record of records) {
        const key = recordKey(record)
        if (memory.current.get(key) === record) memory.current.delete(key)
      }
    } catch {
      setStatus(value => ({ ...value, localError: true }))
    }
  }

  return { status, save, retry: () => trigger.current() }
}
