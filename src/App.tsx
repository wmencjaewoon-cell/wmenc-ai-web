import { ArrowRight, LockKeyhole, RefreshCw } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { createCoreClient, errorDetail, isAccessError, supabase } from './core/client'
import { userErrorMessage } from './core/errors'
import type { ApiErrorDetail, UserContext } from './core/types'
import type { View } from './core/conversation'
import { LoginDialog, Shell, Welcome } from './components/Shell'
import type { AccountLabel, Connection, Theme } from './components/Shell'
import { SearchView } from './components/SearchView'
import type { SearchRequest } from './components/SearchView'

const Workspace = lazy(async () => ({ default: (await import('./Workspace')).Workspace }))

interface ThemeProps {
  theme: Theme
  onTheme: () => void
}

function getTheme(): Theme {
  try {
    const value = localStorage.getItem('wm-ai-theme')
    if (value === 'dark' || value === 'light') return value
  } catch {
    // The current tab can still switch themes.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null)
  const [theme, setTheme] = useState(getTheme)
  const [view, setView] = useState<View>('chat')
  const [login, setLogin] = useState(false)
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    if (!supabase) return
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('wm-ai-theme', theme)
    } catch {
      // The current tab already has the chosen theme.
    }
  }, [theme])

  async function signOut() {
    setAuthError('')
    const result = await supabase?.auth.signOut({ scope: 'local' }).catch(() => null)
    if (result?.error || !result) setAuthError('로그아웃을 완료하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.')
  }

  const themeProps = { theme, onTheme: () => setTheme(value => value === 'light' ? 'dark' : 'light') }
  return <>
    {session
      ? <AccountWorkspace key={session.user.id} session={session} view={view} setView={setView} onSignOut={signOut} {...themeProps} />
      : <GuestWorkspace view={view} setView={setView} connection={session === undefined ? 'checking' : 'guest'}
        onAction={() => setLogin(true)} {...themeProps} />}
    {login && !session && <LoginDialog onClose={() => setLogin(false)} />}
    {authError && session && <p className="floating-error" role="alert">{authError}</p>}
  </>
}

interface NavigationProps {
  view: View
  setView: (view: View) => void
}

function GuestWorkspace({
  view, setView, theme, onTheme, account, onSignOut, connection, fault, onAction,
}: ThemeProps & NavigationProps & {
  account?: AccountLabel; onSignOut?: () => void; connection: Connection; fault?: ApiErrorDetail; onAction: () => void
}) {
  const [search, setSearch] = useState<SearchRequest>({ kind: 'web' })
  function navigate(nextView: View, product?: boolean) {
    if (nextView === 'search') setSearch({ kind: product ? 'products' : 'web' })
    setView(nextView)
  }
  return <Shell view={view} theme={theme} onTheme={onTheme} connection={connection} account={account}
    onAccount={onSignOut ?? onAction} onDeveloper={onAction} onNavigate={navigate} onNew={() => navigate('chat')}
    composer={<footer className="composer-footer guest-footer">
      <div className="guest-gate">
        <div className="gate-icon"><LockKeyhole size={19} /></div>
        <div><strong>{fault ? userErrorMessage(fault, 'connection') : account ? '테스트 접근 권한을 확인하고 있습니다.' : '승인된 테스트 계정으로 시작하세요'}</strong>
          {!fault && <p>{account ? 'AI Core에 연결 중입니다.' : '인테리어마켓 계정으로 WM AI에 접속할 수 있습니다.'}</p>}
        </div>
        {(connection !== 'checking' || !account) && <button type="button" className="button primary" onClick={onAction}>
          {account ? <><RefreshCw size={16} />다시 확인</> : <>로그인<ArrowRight size={16} /></>}
        </button>}
      </div>
    </footer>}>
    {view === 'search' ? <SearchView key={search.kind} initial={search} onLogin={onAction} />
      : <div className="content-scroll welcome-scroll"><Welcome view={view} onNavigate={navigate} onPrompt={onAction} /></div>}
  </Shell>
}

interface Access {
  connection: Connection
  context?: UserContext
  fault?: ApiErrorDetail
}

function AccountWorkspace({
  session, view, setView, theme, onTheme, onSignOut,
}: ThemeProps & NavigationProps & { session: Session; onSignOut: () => void }) {
  const [access, setAccess] = useState<Access>({ connection: 'checking' })
  const [checking, setChecking] = useState(true)
  const [probe, setProbe] = useState(0)
  const userId = session.user.id
  const core = useMemo(() => createCoreClient(
    userId,
    error => setAccess({ connection: 'denied', fault: errorDetail(error) }),
    error => setAccess(current => ({ ...current, connection: 'unavailable', fault: errorDetail(error) })),
  ), [userId])

  useEffect(() => {
    const controller = new AbortController()
    void core.context(controller.signal).then(context => {
      if (!controller.signal.aborted) setAccess({ connection: 'connected', context })
    }).catch(error => {
      if (controller.signal.aborted) return
      setAccess(current => ({
        connection: isAccessError(error) ? 'denied' : 'unavailable',
        fault: errorDetail(error),
        context: isAccessError(error) ? undefined : current.context,
      }))
    }).finally(() => {
      if (!controller.signal.aborted) setChecking(false)
    })
    return () => controller.abort()
  }, [core, probe])

  function check() {
    if (checking) return
    setChecking(true)
    if (!access.context) setAccess({ connection: 'checking' })
    setProbe(value => value + 1)
  }

  const account: AccountLabel = {
    name: access.context?.display_name ?? session.user.email ?? '테스트 계정',
    description: access.context?.representative_region?.region_name ?? '인테리어마켓',
  }
  const connection = checking ? 'checking' : access.connection
  return access.context
    ? <Suspense fallback={<div className="loading-workspace" role="status">작업 공간을 여는 중…</div>}>
      <Workspace userId={userId} core={core} context={access.context} theme={theme} onTheme={onTheme} view={view} setView={setView}
        account={account} onSignOut={onSignOut} connection={connection} fault={access.fault} checking={checking} onCheck={check} />
    </Suspense>
    : <GuestWorkspace view={view} setView={setView} theme={theme} onTheme={onTheme} account={account}
      onSignOut={onSignOut} connection={connection} fault={access.fault} onAction={check} />
}
