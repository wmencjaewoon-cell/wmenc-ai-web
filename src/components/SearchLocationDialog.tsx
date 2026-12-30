import { ChevronRight, Crosshair, Home, MapPin } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CoreClient } from '../core/client'
import { redactSensitive } from '../core/errors'
import type { HomeChoice, SearchLocationChoice, UserContext } from '../core/types'
import { Dialog } from './Shell'

const SHORT_REGIONS = new Set('서울 부산 대구 인천 광주 대전 울산 세종 경기 강원 충북 충남 전북 전남 경북 경남 제주'.split(' '))
const ADMIN_AREA = /^[가-힣][가-힣0-9·]{0,23}(?:특별자치시|특별자치도|광역시|특별시|[시도군구읍면동리가])$/
const BUILDING = /아파트|오피스텔|빌라|타워|센터|관리동|별관|현관|건물|단지|필지|상가|공장|\d{3,}동$/

function administrativeArea(value: string) {
  const area = value.trim().replace(/\s+/g, ' ')
  const words = area.split(' ')
  if (words.length > 4 || !words.every(word => !BUILDING.test(word) && (SHORT_REGIONS.has(word) || ADMIN_AREA.test(word)))) {
    return null
  }
  return area
}

export function SearchLocationDialog({ core, context, onSelect, onClose, forRadiusExpansion }: {
  core: CoreClient; context: UserContext
  onSelect: (choice: SearchLocationChoice | undefined) => void; onClose: () => void
  forRadiusExpansion?: boolean
}) {
  const [showHomes, setShowHomes] = useState(false)
  const [homes, setHomes] = useState<HomeChoice[]>()
  const [homeError, setHomeError] = useState(false)
  const [region, setRegion] = useState('')
  const [regionError, setRegionError] = useState(false)
  const [locating, setLocating] = useState(false)
  const [gpsError, setGpsError] = useState('')
  const homeRequest = useRef<AbortController>(null)
  const mounted = useRef(false)
  const representative = administrativeArea(context.representative_region?.region_name ?? '')

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      homeRequest.current?.abort()
    }
  }, [])

  function loadHomes() {
    setShowHomes(true)
    if (homes || homeRequest.current) return
    const controller = new AbortController()
    homeRequest.current = controller
    setHomeError(false)
    void core.homes(controller.signal).then(value => {
      if (!controller.signal.aborted) setHomes(value)
    }).catch(() => {
      if (!controller.signal.aborted) setHomeError(true)
    }).finally(() => { homeRequest.current = null })
  }

  function useCurrent() {
    if (!navigator.geolocation) {
      setGpsError('현재 브라우저에서 위치를 사용할 수 없습니다.')
      return
    }
    setGpsError('')
    setLocating(true)
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!mounted.current) return
      onSelect({
        label: '현재 위치',
        payload: { location: { source: 'current', latitude: coords.latitude, longitude: coords.longitude, consent: true } },
      })
    }, error => {
      if (!mounted.current) return
      setLocating(false)
      setGpsError(error.code === error.PERMISSION_DENIED ? '위치 권한이 허용되지 않았습니다.' : '현재 위치를 확인할 수 없습니다.')
    }, { enableHighAccuracy: false, timeout: 10_000, maximumAge: 0 })
  }

  return <Dialog title="검색 위치" icon={<MapPin size={18} />} onClose={onClose}>
    <p className="dialog-intro">{forRadiusExpansion ? '더 넓은 반경으로 다시 검색할 기준 위치를 선택해 주세요.'
      : '새 대화에서도 선택한 위치가 채팅 요청에 함께 전송됩니다. 현재 위치는 선택 시점 기준입니다. 자동 선택으로 변경하거나 새로고침·로그아웃하면 해제됩니다. 질문에 지역을 적으면 해당 지역이 우선하며, ‘우리 집’은 등록한 집, ‘내 주변’은 현재 위치를 사용합니다.'}</p>
    <div className="location-choices">
      {!forRadiusExpansion && <button type="button" className="choice-button" onClick={() => onSelect(undefined)}>질문에 따라 자동 선택 <ChevronRight size={15} /></button>}
      <button type="button" className="choice-button" onClick={loadHomes} aria-expanded={showHomes}><Home size={16} />등록한 집 선택 <ChevronRight size={15} /></button>
      {showHomes && <div className="home-choices">
        {!homes && !homeError && <p role="status" className="section-note">등록한 집을 불러오는 중입니다.</p>}
        {homeError && <p role="alert" className="error-text">집 목록을 불러오지 못했습니다. 다시 선택해 주세요.</p>}
        {homes?.length === 0 && <p className="section-note">등록한 집이 없습니다.</p>}
        {homes?.map(home => <button type="button" key={home.id} className="choice-button"
          onClick={() => onSelect({ label: '등록한 집', payload: { home_id: home.id } })}>
          <span>{redactSensitive(home.name)}{home.is_default && <small>기본 집</small>}</span><ChevronRight size={15} />
        </button>)}
      </div>}
      <button type="button" className="choice-button" disabled={locating} onClick={useCurrent}>
        <Crosshair size={16} />{locating ? '현재 위치를 확인하는 중…' : '동의하고 현재 위치 사용'} <ChevronRight size={15} />
      </button>
      {gpsError && <p role="alert" className="error-text">{gpsError}</p>}
      {representative && <button type="button" className="choice-button" onClick={() => onSelect({
        label: '대표동네', representativeRegion: representative,
        payload: { location: { source: 'selected_region', address: representative, radius_m: context.radius_m ?? undefined } },
      })}><MapPin size={16} /><span>대표동네 <small>{representative}</small></span><ChevronRight size={15} /></button>}
    </div>
    <form className="field-form region-form" onSubmit={event => {
      event.preventDefault()
      const address = administrativeArea(region)
      if (!address) {
        setRegionError(true)
        return
      }
      onSelect({ label: '지정 지역', payload: { location: { source: 'selected_region', address } } })
    }}>
      <label>지역 직접 지정<input value={region} autoComplete="off" maxLength={80} placeholder="예: 부산 기장읍"
        onChange={event => { setRegion(event.target.value); setRegionError(false) }} required /></label>
      {regionError && <p className="error-text" role="alert">시·군·구 또는 동·읍·면 단위의 지역만 입력해 주세요.</p>}
      <button type="submit" className="button primary">이 지역 사용</button>
    </form>
  </Dialog>
}
