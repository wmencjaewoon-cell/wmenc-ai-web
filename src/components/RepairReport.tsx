import { AlertTriangle, ArrowUpRight, ChevronRight, MapPin, ShoppingBag } from 'lucide-react'
import type { ReactNode } from 'react'
import { redactSensitive } from '../core/errors'
import type { AnalysisResult, ChatResult, Clarification, NearbyResult, RepairImage, RepairItem, RepairResult, SearchImage } from '../core/types'
import { ChatToolCards } from './ChatToolCards'
import type { NearbyCardActions } from './ChatToolCards'
import { hasMarkdownText } from './chatPresentation'
import { ImageCards, ProductCards, ProductReferenceLinks, RepairImages, SourceCards } from './ResultCards'
import { ACTION, ANALYSIS_STATUS, DIFFICULTY, MANUAL, PHASE, RISK, isProductDetail, safeUrl, searchImageUrls, uniqueProductDetails } from './presentation'

export function ClarificationCard({ card, onSelect, disabled, selected }: {
  card: Clarification; onSelect?: (id: string, label: string) => void; disabled?: boolean; selected?: string
}) {
  return <section className="clarification-card">
    <h3>추가 확인</h3>
    <p>{redactSensitive(card.question)}</p>
    {card.archived && <p className="muted">확인 질문을 이어가려면 처음 질문을 다시 실행해 주세요.</p>}
    {card.photo_requested && <p className="muted">사진이 있으면 전문 A/S 분석에 첨부할 수 있습니다.</p>}
    <div className="choice-list">
      {card.options.map(option => <button key={option.id} type="button" className="choice-button"
        disabled={card.archived || disabled || !onSelect} aria-pressed={selected === option.id}
        onClick={() => onSelect?.(option.id, option.label)}>
        {redactSensitive(option.label)}<ChevronRight size={15} />
      </button>)}
    </div>
  </section>
}

function ListSection({ title, items }: { title: string; items: string[] }) {
  const entries = [...new Set(items.filter(Boolean).map(redactSensitive))]
  if (!entries.length) return null
  return <section className="report-section">
    <h3>{title}</h3>
    <ul className="report-list">{entries.map(item => <li key={item}>{item}</li>)}</ul>
  </section>
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="report-section"><h3>{title}</h3>{children}</section>
}

function urgentRepair(repair: RepairResult) {
  return repair.risk_level === 'high' || repair.hazards.length > 0
}

function SafetyStops({ entries, markdown = '' }: { entries: string[]; markdown?: string }) {
  const stops = [...new Set(entries.map(redactSensitive).map(entry => entry.trim()).filter(Boolean))]
    .filter(entry => !hasMarkdownText(markdown, entry))
  if (!stops.length) return null
  return <section className="report-summary dangerous safety-stops">
    <h3><AlertTriangle size={17} aria-hidden="true" /> 작업 중단 조건</h3>
    <ul className="report-list">{stops.map(stop => <li key={stop}>{stop}</li>)}</ul>
  </section>
}

export function ChatRepairSafety({ repair, markdown }: { repair: RepairResult | null; markdown: string }) {
  return repair && urgentRepair(repair) ? <SafetyStops entries={repair.stop_conditions} markdown={markdown} /> : null
}

interface PhotoReference {
  anchor: string
  step: number
}

function photoPlacements<Photo extends { id: number }>(images: Photo[], addresses: (image: Photo) => string[]) {
  const byId = new Map(images.map(image => [image.id, image]))
  const seen = new Map<string, PhotoReference | undefined>()
  return (ids: number[], owner?: PhotoReference) => {
    const photos: Photo[] = []
    const references = new Map<string, PhotoReference>()
    for (const id of ids) {
      const image = byId.get(id)
      if (!image) continue
      const keys = addresses(image).map(url => {
        const key = new URL(url)
        key.hash = ''
        return key.href
      })
      if (!keys.length) continue
      const duplicate = keys.find(key => seen.has(key))
      const original = duplicate ? seen.get(duplicate) : owner
      if (duplicate) {
        if (original && original.anchor !== owner?.anchor) references.set(original.anchor, original)
      } else {
        photos.push(image)
      }
      for (const key of keys) if (!seen.has(key)) seen.set(key, original)
    }
    return { photos, references: [...references.values()] }
  }
}

function PhotoLinks({ references }: { references: PhotoReference[] }) {
  if (!references.length) return null
  return <div className="place-links">{references.map(({ anchor, step }) =>
    <a key={anchor} className="result-link" href={`#${anchor}`}>{step}단계 참고 사진</a>)}</div>
}

function Items({ items }: { items: (RepairItem & { photos: RepairImage[]; references: PhotoReference[] })[] }) {
  return <ul className="repair-items">
    {items.map((item, index) => <li key={item.id ?? index}>
      <strong>{item.name}</strong>
      <RepairImages images={item.photos} />
      <PhotoLinks references={item.references} />
    </li>)}
  </ul>
}

interface ClarificationActions {
  onSelect?: (id: string, label: string) => void
  disabled?: boolean
  selected?: string
}

export function SpecialistReport({ result, photoKey, onProduct, onNearby, ...clarification }: ClarificationActions & {
  result: AnalysisResult; photoKey: string; onProduct: (query: string) => void; onNearby: () => void
}) {
  const { report, diagnostics, steps, tools, parts, images } = result
  const presentation = result.presentation ?? diagnostics
  const urgent = result.status === 'emergency' || report?.risk_level === 'high'
  const placePhotos = photoPlacements(images, image => {
    const url = safeUrl(image.image_url, 'https:')
    return url && safeUrl(image.source_url, 'https:') ? [url] : []
  })
  const stepPhotos = steps.map((step, index) => {
    const anchor = `${photoKey}-step-${index + 1}`
    return {
      ...step, anchor, ...placePhotos([
        ...step.image_ids, ...images.filter(image => image.related_step_ids.includes(step.step_id)).map(image => image.id),
      ], { anchor, step: index + 1 }),
    }
  })
  const toolPhotos = tools.map(tool => ({ ...tool, ...placePhotos(tool.image_ids) }))
  const partPhotos = parts.map(part => ({ ...part, ...placePhotos(part.image_ids) }))
  return <div className="report">
    {report && <>
      {urgent && <SafetyStops entries={report.stop_conditions} />}
      <div className={result.status === 'emergency' ? 'report-summary dangerous' : 'report-summary'}>
        <div className="result-meta">
          {result.status === 'emergency' && <AlertTriangle size={16} />}
          <span className="pill">{ANALYSIS_STATUS[result.status]}</span>
          {report.issue_area && <span>{redactSensitive(report.issue_area)}</span>}
        </div>
        <h3>{redactSensitive(report.problem_summary)}</h3>
        {report.reason && !(urgent && hasMarkdownText(report.stop_conditions.join(' '), report.reason)) && <p>{redactSensitive(report.reason)}</p>}
        <div className="report-facts">
          <div><span>위험도</span><strong className={report.risk_level === 'high' ? 'danger-text' : ''}>{RISK[report.risk_level]}</strong></div>
          {presentation && <div><span>진단 추정 난이도</span><strong>{DIFFICULTY[presentation.difficulty]}</strong></div>}
          <div><span>권장 조치</span><strong>{ACTION[report.recommended_action]}</strong></div>
          {presentation && <div><span>상세 안내 검증</span><strong>{MANUAL[presentation.manual_status]}</strong></div>}
        </div>
        {report.repairability !== 'unknown' && <p className="report-note">
          {report.repairability === 'repair_possible' ? '진단 결과 수리 가능' : '진단 결과 교체 가능'}
        </p>}
        {report.safety_uncertain && <p className="report-note danger-text">안전 여부를 확인하려면 추가 점검이 필요합니다.</p>}
      </div>
      {!urgent && result.clarification && <ClarificationCard card={result.clarification} {...clarification} />}
      {!urgent && <ListSection title="작업 중단 조건" items={report.stop_conditions} />}
      <ListSection title="위험 요소" items={report.hazards.filter(hazard => !hasMarkdownText(report.stop_conditions.join(' '), hazard))} />
      <ListSection title="관찰 내용" items={report.observations} />
      <ListSection title="예상 원인" items={report.possible_causes} />
      <ListSection title="안전하게 확인할 수 있는 항목" items={report.safe_checks} />
      {stepPhotos.length > 0 && <Section title="상세 수리 단계">
        <ol className="repair-steps">
          {stepPhotos.map((step, index) => <li id={step.anchor} key={step.step_id}>
            <span className="step-number">{index + 1}</span>
            <div className="step-content">
              <span className="step-phase">{PHASE[step.phase]}</span>
              <h4>{redactSensitive(step.title)}</h4><p>{redactSensitive(step.detail)}</p>
              <RepairImages images={step.photos} />
              <PhotoLinks references={step.references} />
            </div>
          </li>)}
        </ol>
      </Section>}
      {toolPhotos.length > 0 && <Section title="필요한 공구"><Items items={toolPhotos} /></Section>}
      {partPhotos.length > 0 && <Section title="필요한 부품"><Items items={partPhotos} /></Section>}
      <ListSection title="전문가 점검 안내" items={report.professional_checks} />
      <ListSection title="전문가용 공구" items={report.professional_tools} />
      <ListSection title="부품 후보" items={report.likely_parts} />
      <ListSection title="수리 개요" items={report.repair_overview} />
      {!result.clarification && <ListSection title="추가 확인 항목" items={report.follow_up_questions} />}
      <ListSection title="분석 한계" items={report.limitations} />
      {(report.purchase_search.length > 0 || report.service_search.length > 0) && <Section title="구매처 및 수리업체">
        <dl className="service-plan">
          {report.purchase_search.map((item, index) => <div key={index}>
            <dt>{item.item}</dt><dd>{item.store_types.join(' · ')}</dd>
            <dd><button type="button" className="text-button" onClick={() => onProduct(item.item)}>
              <ShoppingBag size={15} /> 온라인 구매 검색 <ArrowUpRight size={14} />
            </button></dd>
          </div>)}
          {report.service_search.length > 0 && <div><dt>권장 수리 업종</dt><dd>{report.service_search.join(' · ')}</dd></div>}
        </dl>
        <button type="button" className="button secondary" onClick={onNearby}><MapPin size={16} /> 주변 구매처·수리업체</button>
      </Section>}
    </>}
    {!report && result.clarification && <ClarificationCard card={result.clarification} {...clarification} />}
  </div>
}

export function ChatDetails({ result, photoKey, onLocation, usedRepresentativeRegion, newsSummaries, markdown, nearby, nearbyActions, ...clarification }: ClarificationActions & {
  result: ChatResult; photoKey: string; onLocation: () => void; usedRepresentativeRegion?: boolean; newsSummaries?: ReadonlyMap<number, string>
  markdown: string; nearby?: NearbyResult | null; nearbyActions: NearbyCardActions
}) {
  const repair = result.repair_result
  const guideFailed = repair?.procedure_status === 'validation_failed'
  const stepGroups = result.image_groups.filter(group => group.related_step_id)
  const linkedStepImages = new Set([...stepGroups.flatMap(group => group.image_ids),
    ...(repair?.repair_steps.flatMap(step => step.image_ids) ?? [])])
  const placePhotos = photoPlacements(result.images, searchImageUrls)

  const steps = (guideFailed ? [] : repair?.repair_steps ?? []).map((step, index) => {
    const anchor = `${photoKey}-step-${index + 1}`
    return {
      ...step, anchor, ...placePhotos([
        ...step.image_ids, ...stepGroups.filter(group => group.related_step_id === step.step_id).flatMap(group => group.image_ids),
      ], { anchor, step: index + 1 }),
    }
  })
  const unlinked = (ids: number[]) => ids.filter(id => !linkedStepImages.has(id))
  const itemPhotos = (items: RepairItem[] = []) => items.map(item => ({ ...item, ...placePhotos(guideFailed ? unlinked(item.image_ids) : item.image_ids) }))
  const tools = itemPhotos(repair?.tools)
  const parts = itemPhotos(repair?.parts)
  const imageGroups = result.image_groups.filter(group => !group.related_step_id).map(group => ({
    title: group.title, photos: placePhotos(unlinked(group.image_ids)).photos,
  })).filter(group => group.photos.length > 0)
  const otherImages = placePhotos(unlinked(result.images.map(image => image.id))).photos

  const sharedSources = new Set<string>()
  for (const article of result.tools?.news?.articles ?? []) {
    const url = safeUrl(article.url)
    if (url) sharedSources.add(url)
  }
  const repairSources = (repair?.sources ?? []).flatMap(source => {
    const url = safeUrl(source.url)
    if (!url || sharedSources.has(url)) return []
    sharedSources.add(url)
    return [{ ...source, url }]
  })
  const webSources = result.sources.filter(source => {
    const url = safeUrl(source.url)
    if (!url) return true
    if (sharedSources.has(url)) return false
    sharedSources.add(url)
    return true
  })
  function photos(images: SearchImage[], contain = false) {
    if (!images.length) return null
    const listed = new Set(sharedSources)
    for (const image of images) {
      const url = safeUrl(image.source_url)
      if (url) sharedSources.add(url)
    }
    return <ImageCards images={images} contain={contain} sharedSources={listed} />
  }

  const detailProducts = uniqueProductDetails(result.products)
  const detailIds = new Set(result.products.filter(isProductDetail).map(product => product.id))
  const fallbackIds = new Set(result.product_groups.filter(group => !group.product_ids.some(id => detailIds.has(id)))
    .flatMap(group => group.product_ids))
  const fallbackProducts = detailProducts.length ? result.products.filter(product => fallbackIds.has(product.id)) : result.products
  const groupedProducts = new Set<number>()
  const productGroups = result.product_price_order ? [] : result.product_groups.flatMap(group => {
    const products = detailProducts.filter(product => group.product_ids.includes(product.id) && !groupedProducts.has(product.id))
    for (const product of products) groupedProducts.add(product.id)
    return products.length ? [{ ...group, products }] : []
  })
  const otherProducts = detailProducts.filter(product => !groupedProducts.has(product.id))
  const repairCard = repair && <>
      {repair.procedure_status === 'reviewed' && <h3 className="chat-repair-title">{repair.issue_area} 수리 안내</h3>}
      <div className="report-facts inline-facts">
        {repair.cause_certainty && <div><span>원인 판단</span><strong>{repair.cause_certainty === 'possible' ? '원인 후보 있음' : '미확인'}</strong></div>}
        <div><span>위험도</span><strong>{RISK[repair.risk_level]}</strong></div>
        <div><span>추정 난이도</span><strong>{DIFFICULTY[repair.difficulty]}</strong></div>
        {guideFailed ? <div><span>상세 안내</span><strong>검증 실패</strong></div>
          : <div><span>권장 조치</span><strong>{ACTION[repair.recommended_action]}</strong></div>}
        {(repair.procedure_status === 'reviewed' || repair.procedure_status === 'validated') &&
          <div><span>상세 안내</span><strong>{MANUAL[repair.procedure_status === 'reviewed' ? 'reviewed_guide' : 'validated']}</strong></div>}
      </div>
      {!urgentRepair(repair) && repair.clarification && <ClarificationCard card={repair.clarification} {...clarification} />}
      <ListSection title="적용 조건" items={repair.applicability ?? []} />
      {!urgentRepair(repair) && <ListSection title="작업 중단 조건" items={repair.stop_conditions.filter(stop => !hasMarkdownText(markdown, stop))} />}
      <ListSection title="예상 원인" items={repair.possible_causes.map(cause =>
        [cause.name, cause.reason, cause.unverified && `미확인 · ${cause.unverified}`, cause.confirming_sign].filter(Boolean).join(' · '))} />
      <ListSection title="안전 확인" items={repair.safe_checks} />
      {tools.length > 0 && <Section title="준비물과 공구"><ul className="repair-items">{tools.map((tool, index) =>
        <li key={tool.id ?? index}><strong>{tool.name}</strong>{photos(tool.photos, true)}<PhotoLinks references={tool.references} /></li>)}</ul></Section>}
      {parts.length > 0 && <Section title="필요한 부품"><ul className="repair-items">{parts.map((part, index) =>
        <li key={part.id ?? index}>
          <strong>{redactSensitive(part.name)}</strong>
          {part.purchase_condition && !hasMarkdownText(markdown, part.purchase_condition) &&
            <p className="section-note">{redactSensitive(part.purchase_condition)}</p>}
          {photos(part.photos, true)}<PhotoLinks references={part.references} />
        </li>)}</ul></Section>}
      {steps.length > 0 && <Section title="수리 단계">
        <ol className="repair-steps">{steps.map((step, index) => <li id={step.anchor} key={step.step_id}>
          <span className="step-number">{index + 1}</span>
          <div className="step-content">
            <h4>{redactSensitive(step.title)}</h4><p>{redactSensitive(step.description)}</p>
            {step.precautions && step.precautions !== step.description && <p><strong>주의</strong> {redactSensitive(step.precautions)}</p>}
            {step.completion_check && ![step.description, step.precautions].includes(step.completion_check) &&
              <p><strong>완료 확인</strong> {redactSensitive(step.completion_check)}</p>}
            {photos(step.photos, true)}
            <PhotoLinks references={step.references} />
          </div>
        </li>)}</ol>
      </Section>}
      <ListSection title="전문가 점검 안내" items={repair.professional_checks} />
      <ListSection title="전문가 검색 업종" items={repair.service_search ?? []} />
      <ListSection title="분석 한계" items={repair.limitations} />
      {repairSources.length > 0 && <Section title="수리 안내 출처"><ul className="report-list">{repairSources.map(source =>
        <li key={source.url}><a className="result-link" href={source.url} target="_blank" rel="noreferrer noopener">
          [{source.id}] {source.title} <ArrowUpRight size={14} />
        </a></li>)}</ul></Section>}
    </>
  return <div className="report">
    <ChatToolCards result={result} onLocation={onLocation} usedRepresentativeRegion={usedRepresentativeRegion} newsSummaries={newsSummaries}
      markdown={markdown} nearby={nearby} nearbyActions={nearbyActions} repairCard={repairCard} />
    {webSources.length > 0 && <Section title="웹 검색 출처"><SourceCards sources={webSources} /></Section>}
    {imageGroups.map((group, index) => <Section key={index} title={group.title}>
      {photos(group.photos)}
    </Section>)}
    {otherImages.length > 0 && <Section title="참고 이미지">{photos(otherImages)}</Section>}
    {productGroups.map((group, index) => <Section key={index} title={group.name}>
      <p className="section-note">{group.compatibility_note}</p>
      <ProductCards products={group.products} merchantLinks={result.merchant_search_links} />
    </Section>)}
    {otherProducts.length > 0 && <Section title="온라인 구매 후보">
      <ProductCards products={otherProducts} priceOrder={result.product_price_order} merchantLinks={result.merchant_search_links} />
    </Section>}
    <ProductReferenceLinks products={fallbackProducts} details={detailProducts} merchantLinks={result.merchant_search_links} />
  </div>
}
