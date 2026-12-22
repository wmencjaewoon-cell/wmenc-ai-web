import { Paperclip } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { useMembership } from './threads/state'
import { MAX_DESCRIPTION } from './core/client'
import type { CoreClient } from './core/client'
import { redactSensitive } from './core/errors'
import {
  ACCEPT_MEDIA, DEFAULT_CHAT_OPTIONS, canRetryTurn, matchAttachments, mediaError, normalizeMedia, previousMessages,
} from './core/conversation'
import type { Answer, ChatMode, Conversation, Turn, TurnRequest, View } from './core/conversation'
import type { ApiErrorDetail, ChatOptions, Clarification, ClarificationSelection, SearchLocationChoice, UserContext } from './core/types'
import { useConversations } from './core/useConversations'
import { Composer } from './components/Composer'
import type { AnalysisOptions } from './components/Composer'
import { ConversationThread } from './components/ConversationThread'
import { DeveloperDialog } from './components/DeveloperDialog'
import { NearbyDialog } from './components/NearbyDialog'
import type { NearbyRun } from './components/NearbyDialog'
import { SearchView } from './components/SearchView'
import type { SearchRequest, SearchRun } from './components/SearchView'
import { SearchLocationDialog } from './components/SearchLocationDialog'
import { Dialog, Shell, Welcome } from './components/Shell'
import type { AccountLabel, Connection, Theme } from './components/Shell'

const ThreadsView = lazy(() => import('./threads/ThreadsView'))

interface WorkspaceProps {
  userId: string
  core: CoreClient
  context: UserContext
  theme: Theme
  onTheme: () => void
  view: View
  setView: (view: View) => void
  account: AccountLabel
  onSignOut: () => void
  connection: Connection
  fault?: ApiErrorDetail
  checking: boolean
  onCheck: () => void
}

interface MediaRequest {
  request: Extract<TurnRequest, { mode: 'analysis' }>
  onReady: (files: File[]) => void
}

export function Workspace({
  userId, core, context, theme, onTheme, view: requestedView, setView, account, onSignOut, connection, fault, checking, onCheck,
}: WorkspaceProps) {
  const { member, recheck } = useMembership(core)
  const view = requestedView === 'threads' && !member ? 'chat' : requestedView
  const { conversations, active, streamText, historyStatus, retryHistory, nearbyError, run, expandNearby, stop } = useConversations(core, userId)
  const [currentId, setCurrentId] = useState<string>()
  const [draft, setDraft] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [error, setError] = useState('')
  const [chatOptions, setChatOptions] = useState<ChatOptions>(DEFAULT_CHAT_OPTIONS)
  const [analysisOptions, setAnalysisOptions] = useState<AnalysisOptions>({ includeImages: true, categories: '', symptoms: '' })
  const [search, setSearch] = useState<{ id: number; request: SearchRequest }>({ id: 0, request: { kind: 'web' } })
  const [searchRun, setSearchRun] = useState<SearchRun | null>(null)
  const [developer, setDeveloper] = useState<{ turnId?: string } | null>(null)
  const [nearby, setNearby] = useState(false)
  const [nearbyRun, setNearbyRun] = useState<NearbyRun | null>(null)
  const [selectingLocation, setSelectingLocation] = useState(false)
  const [radiusSearch, setRadiusSearch] = useState<{ run: (choice?: SearchLocationChoice) => void }>()
  const [searchLocation, setSearchLocation] = useState<SearchLocationChoice>()
  const [mediaRequest, setMediaRequest] = useState<MediaRequest | null>(null)
  const [media] = useState(() => new Map<string, File[]>())
  const current = conversations.find(item => item.id === currentId)

  function clearDraft() {
    setDraft('')
    setFiles([])
    setError('')
    setSearchLocation(undefined)
    setRadiusSearch(undefined)
  }

  function navigate(next: View, product = false) {
    if (next === view && !product) return
    setView(next)
    setCurrentId(undefined)
    clearDraft()
    if (next === 'search') {
      setSearchRun(null)
      setSearch(value => ({ id: value.id + 1, request: { kind: product ? 'products' : 'web' } }))
    }
  }

  function openConversation(conversation: Conversation) {
    if (currentId === conversation.id) return
    setView(conversation.mode)
    setCurrentId(conversation.id)
    clearDraft()
  }

  function openProducts(query: string) {
    navigate('search', true)
    setSearch(value => ({ id: value.id + 1, request: { kind: 'products', query } }))
  }

  function addFiles(provided: File[]) {
    if (!provided.length) return
    const upload = [...files, ...normalizeMedia(provided)]
    const error = mediaError(upload)
    if (error) {
      setError(error)
      return
    }
    setFiles(upload)
    setError('')
    if (view !== 'analysis') {
      setCurrentId(undefined)
      setView('analysis')
    }
  }

  function send() {
    if (active || view === 'search' || view === 'threads') return false
    const content = draft.trim()
    const id = crypto.randomUUID()
    let request: TurnRequest
    let title = content
    if (view === 'analysis') {
      const categories = commaList(analysisOptions.categories)
      const symptoms = commaList(analysisOptions.symptoms)
      if ([...content].length > MAX_DESCRIPTION) {
        setError('전문 A/S 설명은 2,000자 이하로 입력해 주세요.')
        return false
      }
      if (!content && !symptoms.length) {
        setError('고장 설명이나 증상 키워드를 입력해 주세요.')
        return false
      }
      if (categories.length > 15 || categories.some(category => [...category].length > 80)
        || symptoms.length > 10 || symptoms.some(symptom => [...symptom].length > 100)) {
        setError('수리 분야는 각 80자·15개 이하, 증상은 각 100자·10개 이하로 입력해 주세요.')
        return false
      }
      title = content || symptoms.join(', ')
      request = {
        mode: 'analysis',
        payload: { description: content, categories, symptoms, include_images: analysisOptions.includeImages },
        attachments: files.map(({ name, size, type }) => ({ name, size, type })),
        mediaKey: id,
      }
      if (files.length) media.set(id, files)
    } else {
      if (!content) return false
      request = {
        mode: 'chat', options: chatOptions,
        messages: [...previousMessages(current?.turns ?? []), { role: 'user', content }],
      }
    }
    const conversation = current ?? createConversation(view, title)
    setCurrentId(conversation.id)
    run(conversation, { id, text: title, request, answers: [] }, files, view === 'chat' ? searchLocation : undefined)
    clearDraft()
    if (view === 'analysis') setAnalysisOptions(value => ({ ...value, categories: '', symptoms: '' }))
    return true
  }

  function withFiles(request: TurnRequest, onReady: (files: File[]) => void) {
    if (request.mode === 'chat' || !request.attachments.length) {
      onReady([])
      return
    }
    const files = media.get(request.mediaKey)
    if (files) onReady(files)
    else setMediaRequest({ request, onReady })
  }

  function retry(turn: Turn) {
    if (!current || active || !canRetryTurn(turn)) return
    const request = refreshedRequest(current, turn)
    withFiles(request, files => run(current, { ...turn, request }, files, request.mode === 'chat' ? searchLocation : undefined))
    if (request.mode === 'chat') setSearchLocation(undefined)
  }

  function answerChoice(turn: Turn, card: Clarification, selection: ClarificationSelection, label: string) {
    if (!current || active) return
    const original = turn.request
    const request: TurnRequest = original.mode === 'analysis'
      ? { ...original, payload: { ...original.payload, clarification_answer: selection } }
      : { ...original, messages: [...original.messages, { role: 'user', content: label }], selection }
    withFiles(request, files => run(current, {
      id: crypto.randomUUID(), text: `${card.question}\n${label}`, request, answers: [],
    }, files, request.mode === 'chat' ? searchLocation : undefined))
    if (request.mode === 'chat') setSearchLocation(undefined)
  }

  function enlargeRadius(turn: Turn, answer: Answer, radius: number) {
    if (!current || active || turn.request.mode !== 'chat') return
    const nearby = answer.nearbyRefresh?.result ?? answer.chat?.tools?.nearby
    const question = turn.request.messages.at(-1)?.content
    if (!question || !nearby?.radius_expansion_suggested || nearby.radius_m == null
      || !Number.isInteger(radius) || radius <= nearby.radius_m || radius > 20_000) return
    const query = Array.from(question).slice(0, 4000).join('')
    const search = (location?: SearchLocationChoice) => expandNearby(current.id, turn.id, answer.id, query, radius, location)
    if (answer.nearbyLocationWasSelected || nearby.location_source === 'current' || nearby.location_source === 'work_site') {
      setRadiusSearch({ run: search })
    } else {
      void search()
    }
  }

  const diagnosticTurn = developer?.turnId
    ? conversations.flatMap(conversation => conversation.turns).find(turn => turn.id === developer.turnId)
    : view !== 'search' ? (current ?? conversations[0])?.turns.at(-1) : undefined

  return <>
    <Shell view={view} theme={theme} onTheme={onTheme} connection={connection} account={account} threadsEnabled={Boolean(member)}
      history={conversations} historyStatus={historyStatus} onRetryHistory={retryHistory}
      activeId={currentId} onHistory={openConversation} onNavigate={navigate}
      onNew={() => { setView('chat'); setCurrentId(undefined); clearDraft() }}
      onAccount={onSignOut} onDeveloper={() => setDeveloper({})} onNearby={() => setNearby(true)}
      composer={view !== 'threads' && view !== 'search' && <Composer mode={view} value={draft} files={files} chatOptions={chatOptions} analysisOptions={analysisOptions}
        locationLabel={searchLocation?.label} onLocation={() => setSelectingLocation(true)}
        busy={Boolean(active)} runningHere={Boolean(active && active.conversationId === currentId)}
        error={error}
        onValue={setDraft} onAttach={addFiles} onRemove={index => { setFiles(value => value.filter((_file, at) => at !== index)); setError('') }}
        onChatOptions={setChatOptions} onAnalysisOptions={setAnalysisOptions} onSend={send} onStop={stop} />}>
      {view === 'threads' && member ? <Suspense fallback={<div className="loading-workspace">Threads 관리 불러오는 중…</div>}>
        <ThreadsView key={member.account_id} member={member} core={core} recheck={recheck} />
      </Suspense> : view === 'search' ? <SearchView key={search.id} core={core} initial={search.request} onResult={setSearchRun} />
        : current ? <ConversationThread key={current.id} conversation={current} busy={Boolean(active)}
          streamText={active?.conversationId === currentId ? streamText : ''} onRetry={retry}
          onDeveloper={turn => setDeveloper({ turnId: turn.id })} onSelect={answerChoice}
          onProduct={openProducts} onNearby={() => setNearby(true)} onLocation={() => setSelectingLocation(true)}
          onExpandNearby={enlargeRadius} expandingId={active?.kind === 'nearby' ? active.answerId : undefined} nearbyError={nearbyError} />
          : <div className="content-scroll welcome-scroll"><Welcome view={view} onPrompt={setDraft} onNavigate={navigate} /></div>}
    </Shell>
    {developer && <DeveloperDialog connection={connection} fault={fault} checking={checking} onCheck={() => { onCheck(); recheck() }} turn={diagnosticTurn}
      search={view === 'search' ? searchRun : undefined} nearby={view === 'analysis' ? nearbyRun : undefined} onClose={() => setDeveloper(null)} />}
    {nearby && <NearbyDialog core={core} onClose={() => setNearby(false)} onRun={setNearbyRun} />}
    {radiusSearch ? <SearchLocationDialog core={core} context={context} forRadiusExpansion onClose={() => setRadiusSearch(undefined)}
      onSelect={choice => { if (choice) radiusSearch.run(choice); setRadiusSearch(undefined) }} />
      : selectingLocation && <SearchLocationDialog core={core} context={context} onClose={() => setSelectingLocation(false)}
      onSelect={choice => { setSearchLocation(choice); setSelectingLocation(false) }} />}
    {mediaRequest && <Reattach request={mediaRequest} onClose={() => setMediaRequest(null)}
      onReady={files => {
        media.set(mediaRequest.request.mediaKey, files)
        setMediaRequest(null)
        mediaRequest.onReady(files)
      }} />}
  </>
}

function commaList(input: string) {
  return input.split(',').map(value => value.trim()).filter(Boolean)
}

function refreshedRequest(conversation: Conversation, turn: Turn): TurnRequest {
  const { request } = turn
  if (request.mode === 'analysis' || request.selection) return request
  const index = conversation.turns.findIndex(entry => entry.id === turn.id)
  return { ...request, messages: [...previousMessages(conversation.turns.slice(0, index)), ...request.messages.slice(-1)] }
}

function createConversation(mode: ChatMode, title: string): Conversation {
  const normalized = redactSensitive(title).replace(/\s+/g, ' ')
  return {
    id: crypto.randomUUID(), mode, title: normalized.length > 72 ? `${normalized.slice(0, 72)}…` : normalized,
    updatedAt: Date.now(), turns: [],
  }
}

function Reattach({ request, onClose, onReady }: { request: MediaRequest; onClose: () => void; onReady: (files: File[]) => void }) {
  const [error, setError] = useState('')
  return <Dialog title="분석 파일 다시 첨부" icon={<Paperclip size={19} />} onClose={onClose}>
    <p className="dialog-intro">이전 요청에 사용한 파일을 선택하면 같은 입력으로 분석을 이어갑니다.</p>
    <ul className="report-list">{request.request.attachments.map((file, index) => <li key={index}>{file.name}</li>)}</ul>
    <label className="field-form">
      원본 파일 선택
      <input type="file" accept={ACCEPT_MEDIA} multiple onChange={event => {
        const files = matchAttachments(request.request.attachments, normalizeMedia(Array.from(event.currentTarget.files ?? [])))
        event.currentTarget.value = ''
        if (files) onReady(files)
        else setError('이전 요청에 첨부한 파일을 모두 다시 선택해 주세요.')
      }} />
    </label>
    {error && <p className="error-text" role="alert">{error}</p>}
  </Dialog>
}
