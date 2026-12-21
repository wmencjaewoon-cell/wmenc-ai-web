import { supabase } from './client'
import type { HistoryRecord } from './conversationHistory'

const ROOMS = 'wm_ai_conversations'
const ENTRIES = 'wm_ai_conversation_entries'
const STORE = 'records'
const PAGE_SIZE = 250
const WRITE_SIZE = 25

let opening: Promise<IDBDatabase> | undefined

function database() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('wm-ai-conversation-history', 1)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: ['row.user_id', 'type', 'row.id'] })
      store.createIndex('account', 'row.user_id')
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => { db.close(); opening = undefined }
      db.onclose = () => { opening = undefined }
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  }).catch((error: unknown) => {
    opening = undefined
    throw error
  })
  return opening
}

export async function readJournal(userId: string): Promise<HistoryRecord[]> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).index('account').getAll(userId)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function writeJournal(records: HistoryRecord[]) {
  if (!records.length) return
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    const store = transaction.objectStore(STORE)
    // Identifiers are immutable, including when two tabs import the same legacy record.
    for (const record of records) {
      const request = store.add(record)
      request.onerror = event => {
        if (request.error?.name === 'ConstraintError') {
          event.preventDefault()
          event.stopPropagation()
        }
      }
    }
  })
}

export async function readCloud(userId: string, signal: AbortSignal): Promise<HistoryRecord[]> {
  const client = await signedInClient(userId)
  const [rooms, entries] = await Promise.all([pages('room'), pages('entry')])
  return [...rooms, ...entries]

  async function pages(type: HistoryRecord['type']) {
    const rows: HistoryRecord[] = []
    let after: string | undefined
    for (;;) {
      let query = client.from(type === 'room' ? ROOMS : ENTRIES).select('*').eq('user_id', userId)
        .order('id').limit(PAGE_SIZE)
      if (after) query = query.gt('id', after)
      const { data, error } = await query.abortSignal(signal)
      if (error || !data) throw new Error('history_read_failed')
      for (const row of data) rows.push({ type, row } as HistoryRecord)
      if (!data.length) return rows
      after = data.at(-1)?.id
    }
  }
}

export async function uploadCloud(userId: string, records: HistoryRecord[], signal: AbortSignal) {
  if (!records.length) return
  const client = await signedInClient(userId)
  // Complete the room inserts before sending entries with room foreign keys.
  for (const type of ['room', 'entry'] as const) {
    const rows = records.filter(record => record.type === type).map(record => record.row)
    for (let offset = 0; offset < rows.length; offset += WRITE_SIZE) {
      const { error } = await client.from(type === 'room' ? ROOMS : ENTRIES)
        .upsert(rows.slice(offset, offset + WRITE_SIZE), { onConflict: 'user_id,id', ignoreDuplicates: true })
        .abortSignal(signal)
      if (error) throw new Error('history_write_failed')
    }
  }
}

async function signedInClient(userId: string) {
  const session = await supabase?.auth.getSession()
  if (!supabase || session?.data.session?.user.id !== userId) throw new Error('history_session_unavailable')
  return supabase
}
