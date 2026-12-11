import { ArrowUp, ChevronDown, FileImage, Film, MapPin, Paperclip, SlidersHorizontal, Square, X } from 'lucide-react'
import { useRef } from 'react'
import type { FormEvent } from 'react'
import { MAX_DESCRIPTION } from '../core/client'
import { ACCEPT_MEDIA } from '../core/conversation'
import type { ChatMode } from '../core/conversation'
import type { ChatOptions, SearchMode } from '../core/types'

export interface AnalysisOptions {
  includeImages: boolean
  categories: string
  symptoms: string
}

interface ComposerProps {
  mode: ChatMode
  value: string
  files: File[]
  chatOptions: ChatOptions
  analysisOptions: AnalysisOptions
  busy: boolean
  runningHere: boolean
  error: string
  locationLabel?: string
  onLocation: () => void
  onValue: (value: string) => void
  onAttach: (files: File[]) => void
  onRemove: (index: number) => void
  onChatOptions: (value: ChatOptions) => void
  onAnalysisOptions: (value: AnalysisOptions) => void
  onSend: () => boolean
  onStop: () => void
}

const OPTIONS = [['web_search', '웹 검색'], ['image_search', '이미지 검색'], ['product_search', '상품 검색']] as const

export function Composer({
  mode, value, files, chatOptions, analysisOptions, busy, runningHere, error, locationLabel, onLocation,
  onValue, onAttach, onRemove, onChatOptions, onAnalysisOptions, onSend, onStop,
}: ComposerProps) {
  const input = useRef<HTMLInputElement>(null)
  const details = useRef<HTMLDetailsElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const analysis = mode === 'analysis'
  const canSend = Boolean(value.trim() || (analysis && analysisOptions.symptoms.trim()))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!busy && canSend && onSend()) details.current?.removeAttribute('open')
  }

  return <footer className="composer-footer">
    <form className="composer" ref={form} onSubmit={submit} aria-label="질문 입력">
      {files.length > 0 && <ul className="attachment-list" aria-label="첨부 파일">
        {files.map((file, index) => <li key={index} title={file.name}>
          {file.type.startsWith('video/') ? <Film size={15} /> : <FileImage size={15} />}
          <span>{file.name}</span>
          <button className="icon-button" type="button" aria-label={`${file.name} 삭제`} onClick={() => onRemove(index)}><X size={14} /></button>
        </li>)}
      </ul>}
      <textarea value={value} rows={2} name="message" aria-label={analysis ? '고장 증상' : '질문'}
        placeholder={analysis ? '어느 부위에 어떤 증상이 있는지 적어 주세요' : 'WM AI에게 무엇이든 물어보세요'}
        onChange={event => onValue(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
            event.preventDefault()
            form.current?.requestSubmit()
          }
        }} />
      <div className="composer-tools">
        <div className="composer-options">
          <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="사진 및 동영상 파일" accept={ACCEPT_MEDIA} multiple
            onChange={event => {
              onAttach(Array.from(event.currentTarget.files ?? []))
              event.currentTarget.value = ''
            }} />
          <button type="button" className="button composer-button" onClick={() => input.current?.click()}
            title="사진·동영상 첨부는 전문 A/S 분석에서 사용합니다." aria-label="사진·동영상 첨부">
            <Paperclip size={17} /><span>첨부</span>
          </button>
          <details className="composer-settings" ref={details}>
            <summary className="button composer-button"><SlidersHorizontal size={16} /><span>{analysis ? '분석 옵션' : '검색 설정'}</span><ChevronDown size={13} /></summary>
            <div className="composer-popover">
              {analysis ? <div className="field-form">
                <label className="check-field"><input type="checkbox" checked={analysisOptions.includeImages}
                  onChange={event => onAnalysisOptions({ ...analysisOptions, includeImages: event.target.checked })} /> 관련 참고 이미지 포함</label>
                <label>수리 분야<input value={analysisOptions.categories} placeholder="쉼표로 구분"
                  onChange={event => onAnalysisOptions({ ...analysisOptions, categories: event.target.value })} /></label>
                <label>증상 키워드<input value={analysisOptions.symptoms} placeholder="쉼표로 구분"
                  onChange={event => onAnalysisOptions({ ...analysisOptions, symptoms: event.target.value })} /></label>
              </div> : OPTIONS.map(([key, label]) => <label className="select-field" key={key}>{label}
                <select value={chatOptions[key]} onChange={event => onChatOptions({ ...chatOptions, [key]: event.target.value as SearchMode })}>
                  <option value="auto">자동</option><option value="on">사용</option><option value="off">사용 안 함</option>
                </select>
              </label>)}
            </div>
          </details>
          {!analysis && <button type="button" className={locationLabel ? 'button composer-button location-selected' : 'button composer-button'}
            aria-label={locationLabel ? `검색 위치: ${locationLabel}` : '검색 위치'} onClick={onLocation}>
            <MapPin size={16} /><span>{locationLabel ?? '검색 위치'}</span>
          </button>}
        </div>
        <div className="composer-send-area">
          {analysis && <span className="text-limit">{[...value].length.toLocaleString('ko-KR')} / {MAX_DESCRIPTION.toLocaleString('ko-KR')}</span>}
          {runningHere ? <button type="button" className="send-button" onClick={onStop} aria-label="요청 중지"><Square size={15} fill="currentColor" /></button>
            : <button className="send-button" type="submit" disabled={!canSend || busy} aria-label="질문 보내기"><ArrowUp size={20} strokeWidth={2.4} /></button>}
        </div>
      </div>
    </form>
    {error && <p className="composer-hint error-text" role="alert">{error}</p>}
    {!error && <p className="composer-hint">{analysis
      ? '사진 최대 5장 · 각 10MB / 동영상 1개 · 30MB · 60초'
      : busy && !runningHere ? '다른 대화에 진행 중인 요청이 있습니다.' : 'Enter로 전송 · Shift + Enter로 줄 바꿈'}</p>}
  </footer>
}
