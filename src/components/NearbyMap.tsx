import { useEffect, useMemo, useRef, useState } from 'react'
import type { LocalBusiness } from '../core/types'

interface KakaoMaps {
  load: (ready: () => void) => void
  LatLng: new (latitude: number, longitude: number) => object
  LatLngBounds: new () => { extend: (point: object) => void }
  Map: new (container: HTMLElement, options: { center: object; level: number }) => { setBounds: (bounds: object) => void }
  Marker: new (options: { map: object; position: object; title: string }) => { setMap: (map: null) => void }
}

const mapKey = import.meta.env.VITE_KAKAO_MAP_JAVASCRIPT_KEY as string
let sdk: Promise<KakaoMaps> | undefined

function loadMaps(): Promise<KakaoMaps> {
  if (!sdk) {
    sdk = new Promise<KakaoMaps>((resolve, reject) => {
      const script = document.createElement('script')
      const fail = () => {
        window.clearTimeout(timeout)
        script.remove()
        reject(new Error('map_unavailable'))
      }
      const timeout = window.setTimeout(fail, 10_000)
      script.src = `https://dapi.kakao.com/v2/maps/sdk.js?${new URLSearchParams({ appkey: mapKey, autoload: 'false' })}`
      script.async = true
      script.onload = () => {
        const maps = (window as Window & { kakao?: { maps: KakaoMaps } }).kakao?.maps
        if (!maps) {
          fail()
          return
        }
        maps.load(() => {
          window.clearTimeout(timeout)
          resolve(maps)
        })
      }
      script.onerror = fail
      document.head.append(script)
    }).catch(error => {
      sdk = undefined
      throw error
    })
  }
  return sdk
}

function MapPanel({ places }: { places: LocalBusiness[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')

  useEffect(() => {
    const node = ref.current
    let cancelled = false
    const removeMarkers: (() => void)[] = []
    void loadMaps().then(maps => {
      if (!node || cancelled) return
      const points = places.map(place => new maps.LatLng(place.latitude, place.longitude))
      const map = new maps.Map(node, { center: points[0], level: 5 })
      const bounds = new maps.LatLngBounds()
      for (const [index, point] of points.entries()) {
        const marker = new maps.Marker({ map, position: point, title: places[index].name })
        removeMarkers.push(() => marker.setMap(null))
        bounds.extend(point)
      }
      if (points.length > 1) map.setBounds(bounds)
      setStatus('ready')
    }).catch(() => {
      if (!cancelled) setStatus('failed')
    })
    return () => {
      cancelled = true
      removeMarkers.forEach(remove => remove())
      node?.replaceChildren()
    }
  }, [places])

  return <div className="nearby-map">
    {status === 'loading' && <p role="status" className="section-note">업체 지도를 불러오는 중입니다.</p>}
    {status === 'failed' && <p role="status" className="section-note">지도를 불러오지 못했습니다. 각 업체의 카카오맵 링크를 열어 주세요.</p>}
    <div ref={ref} className="nearby-map-canvas" role="region" aria-label="검색 업체 위치" hidden={status === 'failed'} />
  </div>
}

export function NearbyMap({ places }: { places: LocalBusiness[] }) {
  const [visible, setVisible] = useState(false)
  const valid = useMemo(() => places.filter(({ latitude, longitude }) =>
    Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180), [places])
  if (!mapKey || !valid.length) return null
  return <div className="nearby-map-control">
    <button type="button" className="button secondary" aria-expanded={visible} onClick={() => setVisible(value => !value)}>
      {visible ? '지도 닫기' : '업체 지도 보기'}
    </button>
    {visible && <MapPanel places={valid} />}
  </div>
}
