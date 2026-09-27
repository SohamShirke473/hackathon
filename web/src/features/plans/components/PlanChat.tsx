import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, MessageCircle, SendHorizontal, Sparkles } from 'lucide-react';

import { Button } from '@/components/ui/button.tsx';
import { Label } from '@/components/ui/label.tsx';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet.tsx';
import { cn } from '@/lib/utils.ts';
import type { Graph, UIMessage } from '@/lib/api/types.ts';
import { useAskQuestion, useMessages } from '../hooks.ts';

const SUGGESTIONS = [
  'What should I do first?',
  'Which documents do I need?',
  'Why is step 3 blocked?',
  'How much will it cost?',
];

interface PlanChatProps {
  planId: string;
  graph: Graph;
}

/** "Ask about this plan" assistant, opened from the plan header. */
export function PlanChat({ planId, graph }: PlanChatProps) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button className="h-11" />}>
        <MessageCircle /> Ask a question
      </SheetTrigger>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b p-4 pr-12">
          <SheetTitle className="flex items-center gap-2 text-base">
            <Sparkles className="size-4 text-primary" aria-hidden="true" /> Ask about this plan
          </SheetTitle>
          <SheetDescription>
            Answers use only this plan’s steps and sources. For legal advice, contact the office.
          </SheetDescription>
        </SheetHeader>
        {open && <ChatBody planId={planId} graph={graph} />}
      </SheetContent>
    </Sheet>
  );
}

function ChatBody({ planId, graph }: PlanChatProps) {
  const messages = useMessages(planId);
  const ask = useAskQuestion(planId);
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const list = messages.data?.data ?? [];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [list.length, ask.isPending]);

  const send = (text: string) => {
    const question = text.trim();
    if (!question || ask.isPending) return;
    setDraft('');
    ask.mutate(question);
  };

  return (
    <>
      <div className="flex-1 overflow-y-auto p-4" aria-live="polite" aria-busy={ask.isPending}>
        {messages.isPending ? (
          <p className="text-sm text-muted-foreground">Loading conversation…</p>
        ) : list.length === 0 ? (
          <div>
            <p className="text-sm text-muted-foreground">Try one of these:</p>
            <ul className="mt-3 space-y-2">
              {SUGGESTIONS.map((s) => (
                <li key={s}>
                  <Button
                    variant="outline"
                    className="h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left"
                    onClick={() => send(s)}
                  >
                    {s}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol className="space-y-4">
            {list.map((m) => (
              <MessageBubble key={m.id} message={m} graph={graph} />
            ))}
            {ask.isPending && (
              <li className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Looking through your plan…
              </li>
            )}
          </ol>
        )}
        {ask.isError && (
          <p role="alert" className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
            {ask.error.message} Your question was not answered — please try again.
          </p>
        )}
        <div ref={endRef} />
      </div>

      <form
        className="border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <Label htmlFor="chat-input" className="sr-only">
          Your question
        </Label>
        <div className="flex items-end gap-2">
          <textarea
            id="chat-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send(draft);
              }
            }}
            rows={2}
            maxLength={8000}
            placeholder="Ask about a step, documents or fees…"
            className="min-h-11 flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <Button type="submit" size="icon" className="size-11" disabled={!draft.trim() || ask.isPending} aria-label="Send question">
            <SendHorizontal />
          </Button>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">Enter to send · Shift + Enter for a new line</p>
      </form>
    </>
  );
}

function MessageBubble({ message, graph }: { message: UIMessage; graph: Graph }) {
  const isUser = message.role === 'user';
  const text = message.parts.map((p) => p.text).join('\n');
  const sources = message.metadata.evidenceIds
    .map((id) => graph.evidence.find((e) => e.id === id))
    .filter((e) => e !== undefined);

  return (
    <li className={cn('flex flex-col', isUser ? 'items-end' : 'items-start')}>
      <span className="sr-only">{isUser ? 'You said:' : 'Assistant said:'}</span>
      <div
        className={cn(
          'max-w-[90%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-sm leading-relaxed',
          isUser ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md border bg-card'
        )}
      >
        {text}
      </div>
      {sources.length > 0 && (
        <ul className="mt-1.5 flex max-w-[90%] flex-wrap gap-1.5" aria-label="Sources">
          {sources.map((ev) => (
            <li key={ev.id}>
              <a
                href={ev.sourceUrl}
                target="_blank"
                rel="noreferrer"
                title={ev.sourceTitle}
                className="inline-flex max-w-64 items-center gap-1 rounded-full border bg-background px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <span className="truncate">{ev.sourceTitle}</span>
                <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
