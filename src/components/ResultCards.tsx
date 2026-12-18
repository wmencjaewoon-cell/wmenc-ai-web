import { ArrowUpRight, Globe2, Image as ImageIcon, ShoppingBag } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { redactSensitive } from '../core/errors'
import type { MerchantSearchLink, Product, RepairImage, SearchImage, Source } from '../core/types'
import { hostOf, productFallbackUrl, productLinkKey, safeUrl, searchImageUrls, timeLabel } from './presentation'

export function SourceCards({ sources }: { sources: Source[] }) {
  return <div className="result-grid">
    {sources.map(source => {
      const href = safeUrl(source.url)
      const title = redactSensitive(source.title)
      return <article className="result-card source-card" key={source.id}>
        <div className="result-meta"><Globe2 size={14} /><span>{hostOf(source.url) || redactSensitive(source.engine ?? '')}</span><span className="source-number">[{source.id}]</span></div>
        <h4>{href ? <a href={href} target="_blank" rel="noreferrer noopener">{title}<ArrowUpRight size={15} /></a> : title}</h4>
        {source.content && <p>{redactSensitive(source.content)}</p>}
        {source.publishedDate && <small>{source.publishedDate}</small>}
      </article>
    })}
  </div>
}

function ResultImage({ urls, alt, contain = false, fallback = null, caption }: {
  urls: string[]; alt: string; contain?: boolean; fallback?: ReactNode; caption?: ReactNode
}) {
  const [index, setIndex] = useState(0)
  const src = urls[index]
  if (!src) return fallback
  return <>
    <img className={contain ? 'result-image contain' : 'result-image'} src={src} alt={redactSensitive(alt)} loading="lazy"
      referrerPolicy="no-referrer" onError={() => setIndex(index + 1)} />
    {caption}
  </>
}

export function ImageCards({ images, contain = false, sharedSources }: {
  images: SearchImage[]; contain?: boolean; sharedSources?: ReadonlySet<string>
}) {
  const sources = new Set(sharedSources)
  const available = images.flatMap(image => {
    const urls = searchImageUrls(image)
    return urls.length ? [{ image, urls }] : []
  })
  if (!available.length) return null
  return <div className="result-grid image-grid">
    {available.map(({ image, urls }) => {
      const source = safeUrl(image.source_url)
      const original = safeUrl(image.image_url)
      const showSource = source && (!sharedSources || !sources.has(source))
      const caption = image.content_verification === 'reviewed'
        ? (image.origin === 'reviewed_guide' ? '검토된 제조사 예시 이미지' : '검토된 사진')
        : '검색 설명을 기준으로 연결한 참고 이미지'
      if (source) sources.add(source)
      return <figure className="result-card visual-card" key={image.id}>
        <ResultImage key={urls.join(' ')} urls={urls} alt={image.title ?? image.description ?? '검색 참고 이미지'} contain={contain} />
        <figcaption>
          {image.title && <h4>{redactSensitive(image.title)}</h4>}
          {image.description && image.description.trim() !== image.title?.trim() && <p>{redactSensitive(image.description)}</p>}
          {contain && image.content_verification && <p>{caption}</p>}
          {showSource && <a className="result-link" href={source} target="_blank" rel="noreferrer noopener">
            <ImageIcon size={14} /> {image.source_domain || hostOf(source)} <ArrowUpRight size={14} />
          </a>}
          {contain && source && !showSource && <small>출처 · {hostOf(source)}</small>}
          {!source && original && <a className="result-link" href={original} target="_blank" rel="noreferrer noopener">이미지 열기 <ArrowUpRight size={14} /></a>}
        </figcaption>
      </figure>
    })}
  </div>
}

const IMAGE_KIND: Record<RepairImage['kind'], string> = {
  tool: '공구', part: '부품', target: '수리 대상', repair_step: '작업 단계', before_after: '작업 전후',
}

export function RepairImages({ images }: { images: RepairImage[] }) {
  const valid = images.flatMap(image => {
    const url = safeUrl(image.image_url, 'https:')
    const source = safeUrl(image.source_url, 'https:')
    return url && source ? [{ image, url, source }] : []
  })
  if (valid.length === 0) return null
  return <div className="result-grid image-grid repair-image-grid">
    {valid.map(({ image, url, source }) => <figure key={image.id} className="result-card visual-card">
      <ResultImage key={url} urls={[url]} alt={image.description} contain />
      <figcaption>
        <div className="result-meta"><span>{IMAGE_KIND[image.kind]}</span><span className="pill">
          {image.verification_status === 'reviewed' ? '검토 승인 이미지' : '검색 설명으로 매칭한 참고 이미지'}
        </span></div>
        <p>{redactSensitive(image.description)}</p>
        <a className="result-link" href={source} target="_blank" rel="noreferrer noopener">출처 · {hostOf(source)} <ArrowUpRight size={14} /></a>
      </figcaption>
    </figure>)}
  </div>
}

function priceLabel(product: Product) {
  if (product.price == null || !Number.isFinite(product.price) || product.price < 0
    || (product.price_basis !== 'search_snippet' && product.price_basis !== 'provider_metadata')) return null
  const number = product.price.toLocaleString('ko-KR', { maximumFractionDigits: 20 })
  if (product.currency === 'KRW') return `${number}원`
  return product.currency ? `${number} ${redactSensitive(product.currency)}` : number
}

function ProductEvidence({ product }: { product: Product }) {
  const source = safeUrl(product.source_url)
  const metadataSource = product.verification_status === 'sale_page_verified' ? safeUrl(product.metadata_source_url) : null
  const checks = [
    { label: '검색 출처', href: source, time: product.retrieved_at },
    { label: '판매 페이지 확인', href: metadataSource, time: metadataSource ? product.metadata_checked_at : null },
  ]
  return <dl className="product-evidence">{checks.map(({ label, href, time }) => {
    const validTime = time && Number.isFinite(Date.parse(time))
    if (!href && !validTime) return null
    return <div key={label}>
      <dt>{label}</dt>
      <dd>
        {href && <span>{hostOf(href)}</span>}
        {validTime && <time dateTime={time}>{timeLabel(time)}</time>}
      </dd>
    </div>
  })}</dl>
}

const SPEC_LABELS = new Map([['indexed_title', '상품명 표기 규격'], ['product_metadata', '판매 페이지 표기 규격']])

const IMAGE_LABELS = {
  merchant_official: '판매처 상품 이미지', manufacturer_official: '제조사 상품 이미지', matched_search: '검색에서 확인한 상품 이미지',
}

function ProductImage({ product }: { product: Product }) {
  const { image_status: status } = product
  const image = status === 'reference' || status === 'unverified' ? null : safeUrl(product.image_url)
  const label = status && status !== 'reference' && status !== 'unverified' ? IMAGE_LABELS[status] : undefined
  const source = safeUrl(product.image_evidence?.source_url)
  return <figure className="product-visual">
    <ResultImage key={image} urls={image ? [image] : []} alt={product.title} contain fallback={
      <div className="result-image product-placeholder"><ImageIcon size={22} aria-hidden="true" />상품 이미지 없음</div>
    } caption={(label || source) && <figcaption>{[label, source && hostOf(source)].filter(Boolean).join(' · ')}</figcaption>} />
  </figure>
}

function ProductActions({ product, merchantLinks }: { product: Product; merchantLinks: MerchantSearchLink[] }) {
  const detail = product.link_status === 'removed_or_discontinued' ? null : safeUrl(product.product_url)
  const fallback = productFallbackUrl(product, merchantLinks)
  const distinctFallback = productLinkKey(product.product_url) === productLinkKey(fallback) ? null : fallback
  const verified = product.link_status === 'verified' || (product.link_status === undefined && product.verification_status === 'sale_page_verified')
  const detailAction = { href: detail, label: verified ? '상품 구매 페이지' : '상품 상세 페이지' }
  const searchAction = { href: distinctFallback, label: `${product.merchant ? `${redactSensitive(product.merchant)} ` : ''}공식 상품 검색` }
  const actions = (verified ? [detailAction, searchAction] : [searchAction, detailAction])
    .flatMap(({ href, label }) => href ? [{ href, label }] : [])
  if (!actions.length) return null
  return <div className="product-actions">{actions.map(({ href, label }, index) =>
    <a key={href} className={`button ${index === 0 ? 'primary' : 'secondary'}`} href={href} target="_blank" rel="noreferrer noopener">
      {label} <ArrowUpRight size={14} aria-hidden="true" />
    </a>)}</div>
}

function ProductGrid({ products, showMerchant, merchantLinks }: {
  products: Product[]; showMerchant: boolean; merchantLinks: MerchantSearchLink[]
}) {
  return <div className="result-grid product-grid">
    {products.map(product => {
      const removed = product.link_status === 'removed_or_discontinued'
      const price = removed ? null : priceLabel(product)
      const specifications = Object.entries(product.specifications ?? {})
      return <article className="result-card visual-card product-card" key={product.id}>
        <ProductImage product={product} />
        <div className="product-body">
          {showMerchant && product.merchant && <div className="result-meta"><ShoppingBag size={14} />{redactSensitive(product.merchant)}</div>}
          <h4>{redactSensitive(product.title)}</h4>
          {removed ? <p className="product-removed">판매 종료 또는 상품 삭제</p> : price ? <div className="product-price">{price}<small>
            {product.price_basis === 'provider_metadata' ? '판매 페이지에서 확인한 가격' : '검색 결과에서 확인한 가격'}
          </small></div> : <p>판매처에서 가격 확인</p>}
          {(product.brand || product.material || specifications.length > 0) && <dl className="product-specs">
            {product.brand && <div><dt>브랜드</dt><dd>{redactSensitive(product.brand)}</dd></div>}
            {product.material && <div><dt>재질</dt><dd>{redactSensitive(product.material)}</dd></div>}
            {specifications.map(([name, value]) => <div key={name}>
              <dt>{SPEC_LABELS.get(name) ?? redactSensitive(name)}</dt><dd>{redactSensitive(value)}</dd>
            </div>)}
          </dl>}
          {!removed && product.availability && <p>{redactSensitive(product.availability)}</p>}
          {product.specification_match === 'unconfirmed' && <p>규격 호환 확인 필요</p>}
          <ProductActions product={product} merchantLinks={merchantLinks} />
          <ProductEvidence product={product} />
        </div>
      </article>
    })}
  </div>
}

export function ProductCards({ products, priceOrder, merchantLinks = [] }: {
  products: Product[]; priceOrder?: boolean; merchantLinks?: MerchantSearchLink[]
}) {
  if (!products.length) return null
  if (priceOrder) return <ProductGrid products={products} showMerchant merchantLinks={merchantLinks} />

  const merchants = new Map<string, Product[]>()
  for (const product of products) {
    const key = product.merchant_id || product.merchant
    const group = merchants.get(key)
    if (group) group.push(product)
    else merchants.set(key, [product])
  }
  return <div className="product-merchants">{[...merchants].map(([id, entries]) => <div key={id}>
    {entries[0].merchant && <p className="product-merchant"><ShoppingBag size={14} />{redactSensitive(entries[0].merchant)}</p>}
    <ProductGrid products={entries} showMerchant={false} merchantLinks={merchantLinks} />
  </div>)}</div>
}

export function ProductReferenceLinks({ products, details, merchantLinks = [] }: {
  products: Product[]; details: Product[]; merchantLinks?: MerchantSearchLink[]
}) {
  const seen = new Set(details.flatMap(product => [productLinkKey(product.product_url), productLinkKey(product.source_url),
    productLinkKey(product.metadata_source_url), productLinkKey(productFallbackUrl(product, merchantLinks))]))
  function linkEntry(url: string, title: string) {
    const href = safeUrl(url)
    const key = productLinkKey(href)
    if (!href || seen.has(key)) return []
    seen.add(key)
    return [{ href, title: redactSensitive(title) }]
  }

  const sections = [
    { title: '공식 상품 검색 페이지', links: merchantLinks.flatMap(link =>
      linkEntry(link.url, [link.merchant, link.product_title].filter(Boolean).join(' · '))) },
    { title: '판매처 검색 페이지', links: products.filter(product => product.link_type === 'search_page')
      .flatMap(product => linkEntry(product.source_url, product.title)) },
    { title: '가격 비교 페이지', links: products.filter(product => product.link_type === 'comparison_page')
      .flatMap(product => linkEntry(product.source_url, product.title)) },
  ]
  return sections.map(section => section.links.length > 0 && <section key={section.title} className="report-section product-reference-links">
    <h3>{section.title}</h3>
    <ul className="report-list">{section.links.map(({ href, title }) => <li key={href}>
      <a className="result-link" href={href} target="_blank" rel="noreferrer noopener">{title} <ArrowUpRight size={14} /></a>
    </li>)}</ul>
  </section>)
}
