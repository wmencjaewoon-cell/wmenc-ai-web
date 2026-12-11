import { ArrowUpRight, Globe2, Image as ImageIcon, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import { redactSensitive } from '../core/errors'
import type { Product, RepairImage, SearchImage, Source } from '../core/types'
import { hostOf, safeUrl } from './presentation'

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

function ResultImage({ urls, alt, contain = false }: { urls: string[]; alt: string; contain?: boolean }) {
  const [index, setIndex] = useState(0)
  const src = urls[index]
  if (!src) return null
  return <img className={contain ? 'result-image contain' : 'result-image'} src={src} alt={redactSensitive(alt)} loading="lazy"
    referrerPolicy="no-referrer" onError={() => setIndex(index + 1)} />
}

export function ImageCards({ images, contain = false, sharedSources }: {
  images: SearchImage[]; contain?: boolean; sharedSources?: ReadonlySet<string>
}) {
  const sources = new Set(sharedSources)
  return <div className="result-grid image-grid">
    {images.map(image => {
      const source = safeUrl(image.source_url)
      const original = safeUrl(image.image_url)
      const urls = [...new Set([safeUrl(image.thumbnail_url), original].filter((url): url is string => Boolean(url)))]
      const showSource = source && (!sharedSources || !sources.has(source))
      if (source) sources.add(source)
      return <figure className="result-card visual-card" key={image.id}>
        <ResultImage key={urls.join(' ')} urls={urls} alt={image.title ?? image.description ?? '검색 참고 이미지'} contain={contain} />
        <figcaption>
          {image.title && <h4>{redactSensitive(image.title)}</h4>}
          {image.description && image.description.trim() !== image.title?.trim() && <p>{redactSensitive(image.description)}</p>}
          {contain && image.content_verification && <p>{image.content_verification === 'reviewed' ? '검토된 사진' : '검색 설명을 기준으로 연결한 사진'}</p>}
          {showSource && <a className="result-link" href={source} target="_blank" rel="noreferrer noopener">
            <ImageIcon size={14} /> {image.source_domain || hostOf(source)} <ArrowUpRight size={14} />
          </a>}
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
  if (product.price == null) return null
  const number = product.price.toLocaleString('ko-KR')
  if (product.currency === 'KRW') return `${number}원`
  return product.currency ? `${number} ${product.currency}` : number
}

const PRODUCT_LINK = { product_page: '상품 구매 페이지', search_page: '판매처 검색', comparison_page: '가격 비교 페이지' }

export function ProductCards({ products }: { products: Product[] }) {
  return <div className="result-grid product-grid">
    {products.map(product => {
      const image = safeUrl(product.image_url)
      const link = safeUrl(product.product_url)
      const source = safeUrl(product.source_url)
      const price = priceLabel(product)
      return <article className="result-card visual-card product-card" key={product.id}>
        {image && <ResultImage key={image} urls={[image]} alt={product.title} contain />}
        <div className="product-body">
          {product.merchant && <div className="result-meta"><ShoppingBag size={14} />{redactSensitive(product.merchant)}</div>}
          <h4>{redactSensitive(product.title)}</h4>
          {price && <div className="product-price">{price}{product.price_basis === 'search_snippet' && <small>검색 시점 가격</small>}</div>}
          {product.description && <p>{redactSensitive(product.description)}</p>}
          {product.availability && <p>{redactSensitive(product.availability)}</p>}
          {product.specification_match === 'unconfirmed' && <p>규격 호환 확인 필요</p>}
          {link && <a className="result-link" href={link} target="_blank" rel="noreferrer noopener">{PRODUCT_LINK[product.link_type]} <ArrowUpRight size={14} /></a>}
          {source && source !== link && <a className="result-link muted" href={source} target="_blank" rel="noreferrer noopener">출처 · {hostOf(source)} <ArrowUpRight size={14} /></a>}
        </div>
      </article>
    })}
  </div>
}
