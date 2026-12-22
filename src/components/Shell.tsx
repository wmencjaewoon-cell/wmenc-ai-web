import {
  ArrowRight, ArrowUpRight, AtSign, BookOpen, ChevronRight, CircleHelp, FileText, Globe2, Hammer,
  History, Landmark, LogIn, LogOut, MapPin, Menu, MessageSquare, Moon, Plus, ShoppingBag,
  Sun, Terminal, X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { Conversation, View } from '../core/conversation'
import { supabase } from '../core/client'
import { redactSensitive } from '../core/errors'

const NAV = [
  { id: 'chat', title: '일반 AI 채팅', icon: MessageSquare },
  { id: 'analysis', title: '전문 A/S 분석', icon: Hammer },
  { id: 'search', title: '통합 검색', icon: Globe2 },
] as const
const THREADS = { title: 'Threads 관리', icon: AtSign }
const FUTURE = [
  { title: '입찰·낙찰 분석', icon: Landmark },
  { title: '견적서 작성', icon: FileText },
  { title: '회사 전문 지식', icon: BookOpen },
]

export type Theme = 'light' | 'dark'
export type Connection = 'guest' | 'checking' | 'connected' | 'denied' | 'unavailable'
const CONNECTION_TEXT: Record<Connection, string> = {
  guest: '로그인 필요', checking: '연결 확인 중', connected: 'Core 연결됨', denied: '접근 제한', unavailable: 'Core 연결 확인 필요',
}

export function ConnectionStatus({ state }: { state: Connection }) {
  return <span className={`connection-status ${state}`}><i aria-hidden="true" />{CONNECTION_TEXT[state]}</span>
}

export function BrandMark({ className = '' }: { className?: string }) {
  return <span className={`brand-mark ${className}`} aria-hidden="true"><i /></span>
}

export interface AccountLabel {
  name: string
  description: string
}

interface ShellProps {
  view: View
  theme: Theme
  connection: Connection
  account?: AccountLabel
  threadsEnabled?: boolean
  history?: Conversation[]
  historyStatus?: { loading: boolean; localError: boolean; remoteError: boolean }
  onRetryHistory?: () => void
  activeId?: string
  onNavigate: (view: View) => void
  onNew: () => void
  onHistory?: (conversation: Conversation) => void
  onTheme: () => void
  onAccount: () => void
  onDeveloper: () => void
  onNearby?: () => void
  children: ReactNode
  composer?: ReactNode
}

export function Shell({
  view, theme, connection, account, history = [], historyStatus, onRetryHistory, activeId, onNavigate, onNew, onHistory, onTheme,
  onAccount, onDeveloper, onNearby, children, composer, threadsEnabled,
}: ShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const nav = view === 'threads' && threadsEnabled ? THREADS : NAV.find(item => item.id === view) ?? NAV[0]
  const ViewIcon = nav.icon
  useEffect(() => {
    if (!mobileOpen) return
    function close(event: KeyboardEvent) {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [mobileOpen])

  return <div className="app-shell">
    {mobileOpen && <button className="mobile-overlay" type="button" aria-label="메뉴 닫기" onClick={() => setMobileOpen(false)} />}
    <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`} id="workspace-menu">
      <div className="sidebar-brand">
        <BrandMark />
        <div><div className="brand-wordmark">WM<span> AI</span></div><span className="brand-company">우명건축</span></div>
        <button type="button" className="sidebar-close icon-button" aria-label="메뉴 닫기" onClick={() => setMobileOpen(false)}><X size={20} /></button>
      </div>
      <button type="button" className="new-chat" onClick={() => { onNew(); setMobileOpen(false) }}>
        <Plus size={19} strokeWidth={2.2} /><span>새 채팅</span>
      </button>
      <div className="sidebar-scroll">
        <nav aria-label="워크스페이스">
          <h2 className="sidebar-label">워크스페이스</h2>
          {NAV.map(({ id, title, icon: Icon }) => <button type="button" key={id}
            className={`sidebar-link ${view === id ? 'selected' : ''}`} aria-current={view === id ? 'page' : undefined}
            onClick={() => { onNavigate(id); setMobileOpen(false) }}>
            <Icon size={17} /><span>{title}</span>{view === id && <ChevronRight className="nav-arrow" size={14} />}
          </button>)}
        </nav>
        <section aria-label="업무 도구">
          <h2 className="sidebar-label">업무 도구</h2>
          {threadsEnabled && <button type="button" className={`sidebar-link ${view === 'threads' ? 'selected' : ''}`}
            aria-current={view === 'threads' ? 'page' : undefined}
            onClick={() => { onNavigate('threads'); setMobileOpen(false) }}>
            <AtSign size={17} /><span>{THREADS.title}</span>{view === 'threads' && <ChevronRight className="nav-arrow" size={14} />}
          </button>}
          {FUTURE.map(({ title, icon: Icon }) => <div className="sidebar-link future-link" key={title}>
            <Icon size={17} /><span>{title}</span><span className="coming">준비 중</span>
          </div>)}
        </section>
        <section className="sidebar-history">
          <h2 className="sidebar-label flex items-center gap-2"><History size={14} /> 최근 대화</h2>
          {historyStatus?.loading && !history.length && <p className="history-empty" role="status">대화를 불러오는 중입니다.</p>}
          {(historyStatus?.localError || historyStatus?.remoteError) && <>
            <p className="history-empty" role="status">{historyStatus.localError
              ? '이 브라우저에 대화를 저장하지 못했습니다.'
              : '서버와 대화를 동기화하지 못했습니다. 이 브라우저의 기록은 보관됩니다.'}</p>
            <button type="button" className="sidebar-link" onClick={onRetryHistory}><History size={15} /> 동기화 다시 시도</button>
          </>}
          {history.length === 0
            ? !historyStatus?.loading && !historyStatus?.remoteError && <p className="history-empty">{account ? '아직 대화가 없습니다.' : '로그인하면 대화를 볼 수 있습니다.'}</p>
            : <ul>{history.map(conversation => <li key={conversation.id}>
              <button type="button" className={`history-item ${activeId === conversation.id ? 'current' : ''}`}
                title={redactSensitive(conversation.title)} aria-current={activeId === conversation.id ? 'page' : undefined}
                onClick={() => { onHistory?.(conversation); setMobileOpen(false) }}>
                {conversation.mode === 'analysis' ? <Hammer size={14} /> : <MessageSquare size={14} />}
                <span>{redactSensitive(conversation.title)}</span>
              </button>
            </li>)}</ul>}
        </section>
      </div>
      <div className="sidebar-footer">
        <button className="theme-toggle" type="button" onClick={onTheme}>
          {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
          {theme === 'light' ? '다크 모드' : '라이트 모드'}
        </button>
        <button type="button" className="account-button" onClick={onAccount} aria-label={account ? '로그아웃' : 'Supabase 로그인'}>
          <span className="account-icon">{account ? account.name.trim().slice(0, 1).toUpperCase() : <LogIn size={17} />}</span>
          <span className="account-label"><strong>{account?.name || '테스트 계정 로그인'}</strong>
            <small>{account?.description || '인테리어마켓 계정'}</small>
          </span>
          {account ? <LogOut size={16} aria-hidden="true" /> : <ArrowUpRight size={16} aria-hidden="true" />}
        </button>
      </div>
    </aside>
    <main className="workspace">
      <header className="workspace-header">
        <div className="header-view">
          <button className="mobile-menu icon-button" type="button" aria-label="메뉴 열기"
            aria-controls="workspace-menu" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Menu size={21} /></button>
          <span className="header-view-icon"><ViewIcon size={17} /></span>
          <h1>{nav.title}</h1>
        </div>
        <div className="header-actions">
          <ConnectionStatus state={connection} />
          {view === 'analysis' && onNearby && <button type="button" className="button top-button" onClick={onNearby}
            aria-label="주변 업체"><MapPin size={16} /><span>주변 업체</span></button>}
          <button type="button" className="button top-button" onClick={onDeveloper}
            aria-label="개발자 테스트"><Terminal size={16} /><span>개발자 테스트</span></button>
        </div>
      </header>
      {children}
      {composer}
    </main>
  </div>
}

export function Welcome({ view, onPrompt, onNavigate }: {
  view: View; onPrompt: (text: string) => void; onNavigate: (view: View, product?: boolean) => void
}) {
  const analysis = view === 'analysis'
  return <div className="welcome">
    <div className="welcome-mark">{analysis ? <Hammer size={29} strokeWidth={1.8} /> : <BrandMark />}</div>
    <h2>{analysis ? '어디가 불편하신가요?' : '무엇을 도와드릴까요?'}</h2>
    <p>{analysis ? '고장 부위와 증상을 설명하고 사진이나 영상을 첨부해 보세요.' : '질문에 답하고, 필요한 자료를 찾고, 수리 방법을 안내합니다.'}</p>
    <div className="welcome-actions">
      <button type="button" className="welcome-card" onClick={() => analysis
        ? onPrompt('서랍 손잡이가 흔들리고 고정 나사가 풀린 것 같아요.') : onNavigate('analysis')}>
        <span className="welcome-card-icon"><Hammer size={19} /></span><ArrowUpRight className="welcome-arrow" size={16} />
        <strong>{analysis ? '손잡이 흔들림' : '고장 증상 분석'}</strong>
        <span>{analysis ? '서랍 손잡이 고정 상태 확인' : '예상 원인과 수리 방법 확인'}</span>
      </button>
      <button type="button" className="welcome-card" onClick={() => analysis
        ? onPrompt('샤워기 호스와 수전이 연결되는 곳에서 물이 새요.') : onNavigate('search')}>
        <span className="welcome-card-icon blue"><Globe2 size={19} /></span><ArrowUpRight className="welcome-arrow" size={16} />
        <strong>{analysis ? '샤워기 누수' : '웹·이미지 검색'}</strong>
        <span>{analysis ? '샤워기 호스 연결부 확인' : '검색 결과와 원본 출처 확인'}</span>
      </button>
      <button type="button" className="welcome-card" onClick={() => analysis
        ? onPrompt('문을 닫을 때 가구 경첩 쪽이 걸리고 문짝이 내려앉았어요.') : onNavigate('search', true)}>
        <span className="welcome-card-icon amber"><ShoppingBag size={19} /></span><ArrowUpRight className="welcome-arrow" size={16} />
        <strong>{analysis ? '가구 경첩 점검' : '공구·부품 구매 검색'}</strong>
        <span>{analysis ? '가구 문짝과 경첩 상태 확인' : '상품과 가격, 구매 링크 확인'}</span>
      </button>
    </div>
  </div>
}

export function Dialog({ title, icon, children, onClose, drawer = false }: {
  title: string; icon?: ReactNode; children: ReactNode; onClose: () => void; drawer?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog className={drawer ? 'dialog drawer' : 'dialog'} ref={ref} aria-label={title}
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="dialog-surface">
      <header className="dialog-header">
        <span>{icon}<h2>{title}</h2></span>
        <button type="button" className="icon-button" aria-label="닫기" onClick={onClose}><X size={20} /></button>
      </header>
      <div className="dialog-content">{children}</div>
    </div>
  </dialog>
}

export function LoginDialog({ onClose }: { onClose: () => void }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || pending) return
    const fields = new FormData(event.currentTarget)
    setError('')
    setPending(true)
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: String(fields.get('email')).trim(),
        password: String(fields.get('password')),
      })
      if (error) {
        setError(error.code === 'invalid_credentials'
          ? '이메일과 비밀번호를 확인해 주세요.'
          : '로그인을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.')
        return
      }
      onClose()
    } catch {
      setError('Supabase Auth에 연결할 수 없습니다.')
    } finally {
      setPending(false)
    }
  }

  return <Dialog title="WM AI 로그인" icon={<LogIn size={19} />} onClose={onClose}>
    <p className="dialog-intro">승인된 인테리어마켓 테스트 계정으로 로그인해 주세요.</p>
    {!supabase ? <p className="inline-notice"><CircleHelp size={17} />프로젝트의 Supabase URL과 공개 키 설정이 필요합니다.</p>
      : <form className="field-form" onSubmit={login}>
        <label>이메일<input type="email" name="email" autoComplete="username" required /></label>
        <label>비밀번호<input type="password" name="password" autoComplete="current-password" required /></label>
        {error && <p className="error-text" role="alert">{error}</p>}
        <button className="button primary" type="submit" disabled={pending}>{pending ? '로그인 중…' : '로그인'} <ArrowRight size={16} /></button>
      </form>}
  </Dialog>
}
