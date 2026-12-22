import { useEffect, useState } from 'react'
import { ArrowUpRight, KeyRound, Play, Square, Users } from 'lucide-react'
import { explain, threadsUrl, timestamp, useManagement, useResource } from './state'
import { roles } from './types'
import type { Account, Automation, Keyword, Member, Page, Preview, Prompt, Settings } from './types'
import { AssessmentView, Pager, ReadState } from './Shared'

const assignable = ['viewer', 'reviewer', 'admin'] as const

function RoleField({ role }: { role?: string }) {
  return <select name="role" aria-label="멤버 역할" defaultValue={role}>
    {assignable.map(value => <option key={value} value={value}>{roles[value]}</option>)}
  </select>
}

function Members() {
  const { data, error } = useResource<Member[]>('members')
  const { change } = useManagement()
  return <section className="th-panel th-stack">
    <h3><Users size={17} /> 멤버 관리</h3>
    <form className="th-row" onSubmit={async event => {
      event.preventDefault()
      const form = event.currentTarget
      const fields = new FormData(form)
      const result = await change('members', { body: { user_id: fields.get('user_id'), role: fields.get('role') }, success: '멤버를 추가했습니다.' })
      if (result) form.reset()
    }}>
      <input name="user_id" className="th-grow" placeholder="Supabase 사용자 UUID" aria-label="사용자 UUID"
        required pattern="[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}" />
      <RoleField /><button className="button primary">멤버 추가</button>
    </form>
    <ReadState data={data} error={error} />
    {data?.map(member => <form className="th-row th-divider" key={member.user_id + member.role} onSubmit={event => {
      event.preventDefault()
      const role = new FormData(event.currentTarget).get('role')
      void change('members/' + member.user_id, { method: 'PATCH', body: { role }, success: '멤버 권한을 변경했습니다.' })
    }}>
      <span className="th-grow">{member.user_id}</span>
      {member.role === 'owner' ? <span className="th-tag">소유자</span> : <>
        <RoleField role={member.role} /><button className="button secondary">권한 변경</button>
        <button className="button secondary danger-text" type="button" onClick={() => void change('members/' + member.user_id, {
          method: 'DELETE', confirm: member.user_id + ' 멤버를 제거할까요?', success: '멤버를 제거했습니다.',
        })}>제거</button>
      </>}
    </form>)}
  </section>
}

function OwnerActions() {
  const { change } = useManagement()
  const [oauth, setOauth] = useState<{ url?: string; until: number }>()
  useEffect(() => {
    if (!oauth) return
    const timer = window.setTimeout(() => setOauth(undefined), Math.max(0, oauth.until - Date.now()))
    return () => window.clearTimeout(timer)
  }, [oauth])
  async function connect() {
    setOauth(undefined)
    const until = Date.now() + 300_000
    const result = await change<{ authorization_url: string }>('account/connect')
    if (result) setOauth({ url: threadsUrl(result.authorization_url, true), until })
  }
  async function action(name: 'verify' | 'refresh' | 'complete' | 'disconnect') {
    const result = await change<Account>('account/' + name, {
      confirm: name === 'disconnect' ? '연결을 해제하면 자동화가 중지되고 대기 작업이 취소됩니다. 진행할까요?' : undefined,
      success: { verify: '연결 검증을 마쳤습니다.', complete: '계정을 연결했습니다.', refresh: '인증을 갱신했습니다.', disconnect: '연결을 해제했습니다.' }[name],
    })
    if (result) setOauth(undefined)
  }
  return <>
    <p>Windows에 기존 토큰이 있으면 연결 검증을 먼저 실행하세요.</p>
    <div className="th-row">
      <button className="button primary" onClick={() => action('verify')}>연결 검증</button>
      <button className="button secondary" onClick={connect}>{oauth ? '연결 다시 시작' : '계정 연결'}</button>
      <button className="button secondary" onClick={() => action('refresh')}>인증 갱신</button>
      <button className="button secondary danger-text" onClick={() => action('disconnect')}>연결 해제</button>
    </div>
    {oauth && (oauth.url ? <div className="th-stack th-inset">
      <p>새 탭에서 승인한 후 5분 안에 이 화면으로 돌아와 연결을 완료하세요.</p>
      <div className="th-row">
        <a className="button primary" href={oauth.url} target="_blank" rel="noopener noreferrer">Threads 승인 열기 <ArrowUpRight size={14} /></a>
        <button className="button secondary" onClick={() => action('complete')}>연결 완료</button>
      </div>
    </div> : <p className="error-text">승인 주소를 확인할 수 없습니다. 다시 연결해 주세요.</p>)}
  </>
}

export function AccountPanel() {
  const { role } = useManagement()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  const { data, error } = useResource<Account>('account')
  const owner = role === 'owner'
  return <>
    <ReadState data={data} error={error} />
    <section className="th-panel th-stack">
      <h3><KeyRound size={17} /> {data?.username ? '@' + data.username : '계정 연결'}</h3>
      {data && <>
        <dl>
          <dt>계정 ID</dt><dd>{data.id}</dd>
          <dt>마지막 검증 상태</dt><dd>{({ connected: '연결됨', disconnected: '연결 해제', expiring: '만료 예정', expired: '만료됨', permission_missing: '권한 부족' })[data.connection_status]}</dd>
          <dt>검증 시각</dt><dd>{timestamp(data.verified_at)}</dd>
          <dt>인증 만료</dt><dd>{timestamp(data.expires_at)} {data.expires_at && Date.parse(data.expires_at) <= now && '· 만료됨'}</dd>
          <dt>연결 권한</dt><dd>{data.scopes.join(', ') || '—'}</dd>
          <dt>등록 시각</dt><dd>{timestamp(data.created_at)}</dd>
          <dt>서버 역할</dt><dd>{data.runtime_role}</dd>
        </dl>
        {data.last_error && <p className="error-text">{explain(data.last_error)}</p>}
      </>}
      {owner && <OwnerActions />}
    </section>
    {owner && <Members />}
  </>
}

export function KeywordPanel() {
  const { admin, change } = useManagement()
  const { data, error } = useResource<Keyword[]>('keywords')
  return <>
    {admin && <form className="th-row" onSubmit={async event => {
      event.preventDefault()
      const form = event.currentTarget
      const keyword = String(new FormData(form).get('keyword')).trim()
      if (keyword && await change('keywords', { body: { keyword }, success: '키워드를 추가했습니다.' })) form.reset()
    }}>
      <input name="keyword" required pattern=".*\S.*" maxLength={80} placeholder="자동 검색 키워드" aria-label="새 키워드" className="th-grow" />
      <button className="button primary">키워드 추가</button>
    </form>}
    <ReadState data={data} error={error} />
    {data?.map(item => <form className="th-panel th-stack" key={item.id + item.keyword} onSubmit={event => {
      event.preventDefault()
      const keyword = String(new FormData(event.currentTarget).get('keyword')).trim()
      if (keyword && keyword !== item.keyword) void change('keywords/' + item.id, { method: 'PATCH', body: { keyword }, success: '키워드를 수정했습니다.' })
    }}>
      <div className="th-row">
        {admin ? <>
          <input name="keyword" className="th-grow" aria-label="키워드 수정" required pattern=".*\S.*" maxLength={80} defaultValue={item.keyword} />
          <button className="button secondary">수정</button>
          <button type="button" className="button secondary" onClick={() => change('keywords/' + item.id, {
            method: 'PATCH', body: { enabled: !item.enabled },
          })}>{item.enabled ? '비활성화' : '활성화'}</button>
          <button type="button" className="button secondary danger-text" onClick={() => change('keywords/' + item.id, {
            method: 'DELETE', confirm: `‘${item.keyword}’ 키워드를 삭제할까요?`, success: '키워드를 삭제했습니다.',
          })}>삭제</button>
        </> : <strong>{item.keyword}</strong>}
      </div>
      <small>{item.enabled ? '활성' : '비활성'} · 등록 {timestamp(item.created_at)} · 마지막 검색 {timestamp(item.last_searched_at)}</small>
    </form>)}
  </>
}

const limits = [
  ['search_interval_minutes', '검색 주기(분)', 15, 1440], ['search_limit', '검색당 게시글 수', 1, 50],
  ['max_analyses_per_run', '실행당 분석 수', 1, 20], ['daily_analysis_limit', '하루 분석 한도', 0, 500],
  ['daily_publish_limit', '하루 게시 한도', 0, 100],
] as const

function Preferences({ settings, automation }: { settings: Settings; automation?: Automation }) {
  const { admin, change } = useManagement()
  const [mode, setMode] = useState(settings.mode)
  const modeChanged = mode !== settings.mode
  return <form className="th-panel th-stack" onSubmit={event => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const body: Partial<Settings> = {}
    if (modeChanged) body.mode = mode
    for (const [key] of limits) {
      const value = Number(form.get(key))
      if (value !== settings[key]) body[key] = value
    }
    if (admin && Object.keys(body).length) void change('settings', { method: 'PATCH', body,
      confirm: modeChanged ? '모드를 바꾸면 기존 예약 작업이 취소되고 자동화가 일시 정지됩니다. 변경할까요?' : undefined,
      success: modeChanged ? '모드를 변경했습니다. 설정을 확인한 뒤 자동화를 다시 시작하세요.' : '설정을 저장했습니다.',
    })
  }}>
    <h3>운영 모드와 한도</h3>
    <fieldset className="th-grid" disabled={!admin}>
      <label>운영 모드<select value={mode} onChange={event => setMode(event.target.value as Settings['mode'])}>
        <option value="semi_auto">반자동</option>
        <option value="auto" disabled={!automation?.publish_enabled || !automation.auto_publish_enabled}>완전자동</option>
      </select></label>
      {limits.map(([name, label, min, max]) => <label key={name}>{label} · {min}~{max}
        <input type="number" name={name} required min={min} max={max} defaultValue={settings[name]} />
      </label>)}
    </fieldset>
    <small>{mode === 'auto' ? '완전자동은 예약 작업에서 댓글을 자동 게시할 수 있습니다.' : '반자동은 초안 작성 후 검토와 게시가 필요합니다.'} 분석 한도에는 미리보기, 재생성, 실패한 시도가 포함됩니다.</small>
    {admin && <div><button className="button primary">설정 저장</button></div>}
  </form>
}

export function AutomationPanel() {
  const { admin, change, enqueue, pending } = useManagement()
  const { data, error } = useResource<Automation>('automation/status')
  const settings = useResource<Settings>('settings')
  return <>
    <ReadState data={data} error={error} />
    {data && <section className="th-panel th-stack">
      <h3>자동화 상태 <span className="th-tag">{({ stopped: '정지', paused: '일시 정지', running: '실행 중', error: '오류' })[data.status]}</span></h3>
      <dl>
        <dt>다음 실행</dt><dd>{timestamp(data.next_run_at)}</dd>
        <dt>서버 허용</dt><dd>작업 {data.worker_enabled ? '켜짐' : '꺼짐'} · 게시 {data.publish_enabled ? '켜짐' : '꺼짐'} · 자동 게시 {data.auto_publish_enabled ? '켜짐' : '꺼짐'}</dd>
        <dt>설정 세대</dt><dd>{data.generation}</dd>
        {data.paused_reason && <><dt>정지 사유</dt><dd>{explain(data.paused_reason)}</dd></>}
        {data.last_error && <><dt>최근 오류</dt><dd className="danger-text">{explain(data.last_error)}</dd></>}
      </dl>
      {admin && <div className="th-row">
        <button className="button primary" disabled={!data.worker_enabled || data.automation_enabled ||
          (data.mode === 'auto' && !(data.auto_publish_enabled && data.publish_enabled))}
          onClick={() => change('automation/start', {
            confirm: data.mode === 'auto' ? '완전자동을 시작하면 실제 댓글이 게시될 수 있습니다. 시작할까요?' : '반자동 검색을 시작할까요?',
            success: '자동화를 시작했습니다.',
          })}><Play size={14} />자동화 시작</button>
        <button className="button secondary" onClick={() => change('automation/stop', {
          confirm: '예약 자동 작업을 중지할까요? 수동 작업과 이미 전송한 요청은 계속 처리됩니다.', success: '자동화를 중지했습니다.',
        })}><Square size={13} />중지</button>
        <button className="button secondary" disabled={!data.worker_enabled || pending('automation')}
          onClick={() => enqueue('automation/run')}>다음 키워드 한 번 실행</button>
      </div>}
    </section>}
    <ReadState {...settings} />
    {settings.data && <Preferences settings={settings.data} automation={data} key={JSON.stringify(settings.data)} />}
  </>
}

function PromptForm() {
  const [preview, setPreview] = useState<Preview>()
  const { change } = useManagement()
  return <form className="th-panel th-stack" onChange={() => setPreview(undefined)} onSubmit={async event => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const test = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'test'
    const instructions = String(form.get('instructions')).trim()
    const tone = String(form.get('tone')).trim()
    const text = String(form.get('text')).trim()
    if (!instructions || !tone || (test && !text)) return
    if (test) {
      setPreview(undefined)
      setPreview(await change<Preview>('prompts/test', { body: { instructions, tone, text } }))
    } else await change('prompts', { body: { instructions, tone }, success: '지침을 저장했습니다. 목록에서 활성화할 수 있습니다.' })
  }}>
    <label>추가 지침<textarea name="instructions" maxLength={600} required rows={3} /></label>
    <label>말투<input name="tone" maxLength={100} required /></label>
    <label>미리보기용 게시글<textarea name="text" maxLength={1600} rows={3} /></label>
    <div className="th-row">
      <button className="button primary" value="save">지침 저장</button>
      <button className="button secondary" value="test" onClick={event => {
        const field = event.currentTarget.form?.querySelector('textarea[name=text]') as HTMLTextAreaElement
        if (!field.value.trim()) {
          event.preventDefault()
          field.focus()
          field.setCustomValidity('미리보기용 게시글을 입력해 주세요.')
          field.reportValidity()
          field.setCustomValidity('')
        }
      }}>미리보기</button><small>분석 한도 1회 사용</small>
    </div>
    {preview && <div className="th-inset th-stack">
      <h3>미리보기 · {preview.elapsed_ms}ms</h3>
      <AssessmentView value={preview.analysis} />
      {preview.analysis.comment && <p>{preview.analysis.comment}</p>}
    </div>}
  </form>
}

export function PromptPanel() {
  const [offset, setOffset] = useState(0)
  const { admin, change } = useManagement()
  const { data, error } = useResource<Page<Prompt>>('prompts?limit=20&offset=' + offset)
  const settings = useResource<Settings>('settings')
  return <>
    {admin && <PromptForm />}
    <ReadState {...settings} />
    <ReadState data={data?.items} error={error} />
    {data?.items.map(prompt => <section className="th-panel th-stack" key={prompt.id}>
      <div className="th-row th-between">
        <h3>{prompt.tone}</h3>
        {settings.data?.active_prompt_id === prompt.id ? <span className="th-tag">사용 중</span> :
          admin && <button className="button secondary" onClick={() => change(`prompts/${prompt.id}/activate`, {
            confirm: '지침을 활성화하면 기존 예약 작업이 취소되고 자동화가 일시 정지됩니다. 적용할까요?',
            success: '지침을 적용했습니다. 자동화 설정을 확인한 후 다시 시작하세요.',
          })}>활성화</button>}
      </div>
      <p>{prompt.instructions}</p><small>{timestamp(prompt.created_at)} · 작성자 {prompt.created_by}</small>
    </section>)}
    <Pager offset={offset} next={data?.next_offset} move={setOffset} />
  </>
}
