import { ChatMarkdown } from "./ChatMarkdown.tsx"

/** Presentation only: stored quotations remain unchanged for citation validation. */
export function SourceExcerpt({ text }: { text: string }) {
  const portalError = /\biView has timed out\b|\bexpired content from the cache\b|\bsession (?:has )?expired\b|\baccess denied\b/i.test(text)
  const excerpt = (
    <div className="max-h-80 min-w-0 overflow-auto overscroll-contain border-l-2 border-primary/40 pl-3 text-muted-foreground" role="region" aria-label="Captured source excerpt" tabIndex={0}>
      <ChatMarkdown text={text} />
    </div>
  )
  return (
    <div className="mt-3 min-w-0 space-y-2">
      {portalError ? (
        <>
          <p className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
            The captured page includes a portal error or expired session notice. This extract may not contain usable procedure information. Open the original source to check it.
          </p>
          <details>
            <summary className="cursor-pointer text-xs font-medium">Show captured text</summary>
            <div className="mt-2">{excerpt}</div>
          </details>
        </>
      ) : excerpt}
      <p className="text-xs text-muted-foreground">Captured excerpt; the full page may contain additional conditions.</p>
    </div>
  )
}
