import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { redactSensitive } from '../core/errors'
import { safeUrl } from './presentation'

export function AnswerMarkdown({ text }: { text: string }) {
  return <div className="markdown">
    <Markdown
      remarkPlugins={[remarkGfm]}
      skipHtml
      disallowedElements={['img', 'input']}
      urlTransform={url => safeUrl(url) ?? ''}
      components={{ a: ({ href, children }) => href
        ? <a href={href} target="_blank" rel="noreferrer noopener">{children}</a> : <span>{children}</span> }}
    >{redactSensitive(text)}</Markdown>
  </div>
}
