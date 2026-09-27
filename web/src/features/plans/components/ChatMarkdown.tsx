import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"

/** No raw HTML; Markdown's default URL sanitizer rejects unsafe protocols. */
export function ChatMarkdown({ text }: { text: string }) {
  return (
    <div className="max-w-full min-w-0 space-y-3 text-sm leading-7 [overflow-wrap:anywhere] [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_h1]:mt-4 [&_h1]:font-semibold [&_h2]:mt-4 [&_h2]:font-semibold [&_h3]:mt-3 [&_h3]:font-semibold [&_hr]:my-4 [&_li]:pl-1 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:whitespace-pre-wrap [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5">
      <Markdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium [overflow-wrap:anywhere] text-primary underline underline-offset-3"
            >
              {children}
            </a>
          ),
          img: ({ alt }) => <span>{alt}</span>,
          table: ({ children }) => (
            <div className="max-w-full overflow-x-auto" role="region" aria-label="Source table" tabIndex={0}>
              <table className="w-full min-w-80 border-collapse text-left text-xs">
                {children}
              </table>
            </div>
          ),
          th: ({ children }) => (
            <th className="min-w-28 border p-2 font-semibold">{children}</th>
          ),
          td: ({ children }) => (
            <td className="min-w-28 border p-2 align-top">{children}</td>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  )
}
