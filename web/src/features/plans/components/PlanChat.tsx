import { useEffect, useRef, useState } from "react"
import { useChat } from "@ai-sdk/react"
import { DefaultChatTransport, type UIMessage as SdkMessage } from "ai"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import {
  ExternalLink,
  Loader2,
  MessageCircle,
  Mic,
  MicOff,
  SendHorizontal,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react"
import { Button } from "@/components/ui/button.tsx"
import { Label } from "@/components/ui/label.tsx"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet.tsx"
import { cn } from "@/lib/utils.ts"
import { env } from "@/env.ts"
import { plansApi } from "@/lib/api/client.ts"
import { getSessionToken } from "@/lib/api/auth-token.ts"
import type { Graph, UIMessage, ResearchProgress } from "@/lib/api/types.ts"
import { planKeys } from "../hooks.ts"
import { ChatMarkdown } from "./ChatMarkdown.tsx"
import { ResearchActivity } from "./ResearchActivity.tsx"
import { mockChatResponse } from "@/lib/api/mock/chat-stream.ts"
import { useSpeechRecognition } from "@/hooks/use-speech-recognition.ts"
import { useSpeechSynthesis } from "@/hooks/use-speech-synthesis.ts"

const SPEECH_LOCALES: Record<string, string> = {
  en: "en-US",
  hi: "hi-IN",
  mr: "mr-IN",
}

function messageText(message: ChatMessage): string {
  const streamed = message.parts.find((p) => p.type === "data-answer")
  return (
    streamed?.data.text ??
    message.parts
      .filter((p) => p.type === "text")
      .map((p) => p.text)
      .join("\n")
  )
}

type ChatMessage = SdkMessage<
  UIMessage["metadata"],
  {
    answer: { text: string; state: string }
    run: { runId: string; stage: string; research?: ResearchProgress }
  }
>
const SUGGESTIONS = [
  "What should I do first?",
  "Which documents do I need?",
  "Which official website should I use?",
  "How much will it cost?",
]
interface PlanChatProps {
  planId: string
  graph: Graph
  initialPrompt?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export function PlanChat({ planId, graph, initialPrompt, open: controlledOpen, onOpenChange }: PlanChatProps) {
  const [localOpen, setLocalOpen] = useState(false)
  const open = controlledOpen ?? localOpen
  const setOpen = onOpenChange ?? setLocalOpen
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button className="fixed right-4 bottom-4 z-40 h-12 rounded-full px-5 shadow-lg sm:right-6 sm:bottom-6" />}>
        <MessageCircle /> Ask a question
      </SheetTrigger>
      <SheetContent
        side="right"
        className="min-h-0 gap-0 overflow-hidden p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[640px]"
      >
        <SheetHeader className="shrink-0 border-b p-5 pr-12">
          <SheetTitle className="flex items-center gap-2 text-base">
            <Sparkles className="size-4 text-primary" /> Ask about this plan
          </SheetTitle>
          <SheetDescription>
            Answers reuse saved evidence and research missing details when needed.
            Final answers are checked against their sources.
          </SheetDescription>
        </SheetHeader>
        {open && <LoadChat planId={planId} graph={graph} initialPrompt={initialPrompt} />}
      </SheetContent>
    </Sheet>
  )
}

function LoadChat(props: PlanChatProps) {
  const history = useQuery({
    queryKey: ["chat-history", props.planId],
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const [plan, messages] = await Promise.all([
        plansApi.getPlan(props.planId),
        plansApi.listMessages(props.planId),
      ])
      const run = plan.activeRunId
        ? await plansApi.getRun(props.planId, plan.activeRunId)
        : null
      return {
        messages: messages.data as ChatMessage[],
        activeRunId: run?.intent === "ask" ? run.id : null,
      }
    },
  })
  if (history.isPending || history.isFetching)
    return (
      <p className="p-5 text-sm text-muted-foreground">Loading conversation…</p>
    )
  if (history.isError)
    return (
      <div role="alert" className="p-5">
        Could not load the conversation.{" "}
        <Button variant="outline" onClick={() => void history.refetch()}>
          Retry
        </Button>
      </div>
    )
  return (
    <ChatBody
      {...props}
      initialMessages={history.data.messages}
      activeRunId={history.data.activeRunId}
    />
  )
}

function ChatBody({
  planId,
  graph,
  initialMessages,
  activeRunId,
  initialPrompt,
}: PlanChatProps & {
  initialMessages: ChatMessage[]
  activeRunId: string | null
}) {
  const queryClient = useQueryClient()
  const { i18n } = useTranslation()
  const speechLocale =
    SPEECH_LOCALES[(i18n.language ?? "en").split("-")[0]] ?? "en-US"
  const synthesis = useSpeechSynthesis(speechLocale)
  const [autoSpeak, setAutoSpeak] = useState(false)
  const [runId, setRunId] = useState(activeRunId)
  const [stage, setStage] = useState(activeRunId ? "queued" : "")
  const [research, setResearch] = useState<ResearchProgress>()
  const [draft, setDraft] = useState(initialPrompt ?? "")
  const [actionError, setActionError] = useState("")
  const [stopping, setStopping] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const followBottom = useRef(true)
  const recognition = useSpeechRecognition(speechLocale, setDraft)
  const [transport] = useState(
    () =>
      new DefaultChatTransport<ChatMessage>({
        api: `${env.VITE_API_URL.replace(/\/$/, "")}/api/plans/${encodeURIComponent(planId)}/chat-stream`,
        headers: async () => {
          const token = await getSessionToken()
          return token
            ? { Authorization: `Bearer ${token}` }
            : ({} as Record<string, string>)
        },
        prepareSendMessagesRequest: async ({ messages }) => {
          const message = messages.at(-1)!
          const plan = await plansApi.getPlan(planId)
          return {
            body: {
              requestId: crypto.randomUUID(),
              expectedRevision: plan.revision,
              intent: "ask",
              message: {
                id: message.id,
                role: "user",
                parts: [
                  {
                    type: "text",
                    text: message.parts
                      .filter((p) => p.type === "text")
                      .map((p) => p.text)
                      .join("\n"),
                  },
                ],
              },
            },
          }
        },
        prepareReconnectToStreamRequest: ({ api, body }) => ({
          api: `${api}?runId=${encodeURIComponent(String(body?.runId ?? activeRunId ?? ""))}`,
        }),
        fetch: async (input, init) => {
          if (plansApi.isMock)
            return mockChatResponse(
              planId,
              init?.method === "POST"
                ? JSON.parse(String(init.body))
                : (new URL(String(input)).searchParams.get("runId") ?? "")
            )
          const response = await fetch(input, init)
          if (!response.ok) {
            const body = (await response.json().catch(() => null)) as {
              message?: string
            } | null
            throw new Error(
              body?.message ?? `Chat request failed (${response.status}).`
            )
          }
          return response
        },
      })
  )
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: planKeys.messages(planId) })
    void queryClient.invalidateQueries({ queryKey: planKeys.detail(planId) })
  }
  const {
    messages,
    setMessages,
    sendMessage,
    status,
    error,
    resumeStream,
    stop,
  } = useChat<ChatMessage>({
    id: planId,
    messages: initialMessages,
    transport,
    resume: Boolean(activeRunId),
    generateId: () => crypto.randomUUID(),
    onData: (part) => {
      if (part.type === "data-run") {
        setRunId(part.data.runId)
        setStage(part.data.stage)
        setResearch(part.data.research)
      }
    },
    onFinish: ({ isDisconnect, isError, message }) => {
      if (!isDisconnect && !isError) {
        setRunId(null)
        if (autoSpeak) {
          const text = messageText(message)
          if (text) synthesis.speak(message.id, text)
        }
      }
      refresh()
    },
    onError: refresh,
  })
  const busy = status === "submitted" || status === "streaming"
  useEffect(() => {
    if (followBottom.current && scrollRef.current)
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
  }, [messages, stage, busy])
  const send = (text: string) => {
    if (!text.trim() || busy || stopping) return
    if (recognition.listening) recognition.stop()
    setDraft("")
    setActionError("")
    setStage("queued")
    setResearch(undefined)
    followBottom.current = true
    void sendMessage({ text: text.trim() })
  }
  const cancel = async () => {
    setStopping(true)
    try {
      if (runId) await plansApi.cancelRun(planId, runId)
      await stop()
      setRunId(null)
      setMessages((list) =>
        list.filter((m) => m.metadata?.completionState !== "streaming")
      )
      refresh()
    } catch (e) {
      setActionError(
        e instanceof Error ? e.message : "Could not stop the answer."
      )
    } finally {
      setStopping(false)
    }
  }
  return (
    <>
      {synthesis.supported && (
        <div className="flex shrink-0 items-center justify-end gap-2 border-b px-5 py-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 text-xs text-muted-foreground"
            aria-pressed={autoSpeak}
            onClick={() => {
              if (autoSpeak) synthesis.cancel()
              setAutoSpeak((v) => !v)
            }}
          >
            {autoSpeak ? (
              <Volume2 className="size-3.5" />
            ) : (
              <VolumeX className="size-3.5" />
            )}
            Read answers aloud
          </Button>
        </div>
      )}
      <div
        ref={scrollRef}
        className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain p-5"
        onScroll={(e) => {
          const el = e.currentTarget
          followBottom.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 100
        }}
      >
        {!messages.length && (
          <div>
            <p className="text-sm text-muted-foreground">
              Ask about the next step, documents, or official links.
            </p>
            <ul className="mt-4 space-y-2">
              {SUGGESTIONS.map((s) => (
                <li key={s}>
                  <Button
                    variant="outline"
                    className="h-auto min-h-11 w-full justify-start py-2 text-left whitespace-normal"
                    onClick={() => send(s)}
                  >
                    {s}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ol className="space-y-5">
          {messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              graph={graph}
              synthesis={synthesis}
            />
          ))}
        </ol>
        {research && <ResearchActivity research={research} />}
        {busy && (
          <p
            role="status"
            className="mt-4 flex items-center gap-2 text-xs text-muted-foreground"
          >
            <Loader2 className="size-3.5 animate-spin" />
            {stage === "validating"
              ? "Checking the answer against its sources…"
              : stage === "queued"
                ? "Waiting for the assistant…"
                : ['searching', 'extracting'].includes(stage)
                  ? "Researching missing details…"
                  : "Preparing your answer…"}
          </p>
        )}
        {(error || actionError || recognition.error) && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-destructive/30 p-3 text-sm"
          >
            <p>
              {actionError ||
                error?.message ||
                `Voice input failed (${recognition.error}).`}
            </p>
            {runId && (
              <Button
                variant="outline"
                className="mt-2"
                onClick={() => void resumeStream({ body: { runId } })}
              >
                Reconnect to answer
              </Button>
            )}
          </div>
        )}
      </div>
      <form
        className="shrink-0 border-t bg-background p-4"
        onSubmit={(e) => {
          e.preventDefault()
          send(draft)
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
            rows={2}
            maxLength={8000}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault()
                send(draft)
              }
            }}
            placeholder={
              recognition.listening
                ? "Listening…"
                : "Ask about a step, documents or fees…"
            }
            className={cn(
              "max-h-40 min-h-12 min-w-0 flex-1 resize-y rounded-xl border border-input bg-background px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring",
              recognition.listening && "border-primary"
            )}
          />
          {recognition.supported && (
            <Button
              type="button"
              variant={recognition.listening ? "default" : "outline"}
              size="icon"
              className="size-11 shrink-0"
              disabled={busy || stopping}
              aria-pressed={recognition.listening}
              aria-label={
                recognition.listening ? "Stop voice input" : "Start voice input"
              }
              onClick={() =>
                recognition.listening ? recognition.stop() : recognition.start()
              }
            >
              {recognition.listening ? (
                <MicOff className="animate-pulse" />
              ) : (
                <Mic />
              )}
            </Button>
          )}
          {busy ? (
            <Button
              type="button"
              size="icon"
              className="size-11 shrink-0"
              disabled={!runId || stopping}
              onClick={() => void cancel()}
              aria-label="Stop answer"
            >
              <Square className="size-4" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              className="size-11 shrink-0"
              disabled={!draft.trim() || stopping}
              aria-label="Send question"
            >
              <SendHorizontal />
            </Button>
          )}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Enter to send · Shift + Enter for a new line
        </p>
      </form>
    </>
  )
}

function MessageBubble({
  message,
  graph,
  synthesis,
}: {
  message: ChatMessage
  graph: Graph
  synthesis: ReturnType<typeof useSpeechSynthesis>
}) {
  const isUser = message.role === "user"
  const streamed = message.parts.find((p) => p.type === "data-answer")
  const text = messageText(message)
  const speaking = synthesis.speakingId === message.id
  const sources = [
    ...new Map(
      (message.metadata?.evidenceIds ?? [])
        .map((id) => graph.evidence.find((e) => e.id === id))
        .filter((e) => e !== undefined)
        .map((e) => [e.sourceUrl, e])
    ).values(),
  ]
  if (!text) return null
  return (
    <li
      className={cn(
        "flex min-w-0 flex-col",
        isUser ? "items-end" : "items-start"
      )}
    >
      <span className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {isUser ? "You" : "Plan assistant"}
        {!isUser && synthesis.supported && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-6 text-muted-foreground"
            aria-pressed={speaking}
            aria-label={speaking ? "Stop reading answer" : "Read answer aloud"}
            onClick={() =>
              speaking ? synthesis.cancel() : synthesis.speak(message.id, text)
            }
          >
            {speaking ? (
              <VolumeX className="size-3.5" />
            ) : (
              <Volume2 className="size-3.5" />
            )}
          </Button>
        )}
      </span>
      <div
        className={cn(
          "max-w-full min-w-0 rounded-2xl px-4 py-3 text-sm [overflow-wrap:anywhere]",
          isUser
            ? "max-w-[90%] rounded-br-md bg-primary whitespace-pre-wrap text-primary-foreground"
            : "w-full rounded-bl-md border bg-card"
        )}
      >
        {isUser ? text : <ChatMarkdown text={text} />}
        {streamed?.data.state === "streaming" && (
          <p className="mt-3 text-xs text-muted-foreground">
            Draft · source check pending
          </p>
        )}
      </div>
      {sources.length > 0 && (
        <ul
          className="mt-2 flex max-w-full flex-wrap gap-2"
          aria-label="Sources"
        >
          {sources.map((ev) => (
            <li key={ev.sourceUrl} className="max-w-full min-w-0">
              <a
                href={ev.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={ev.sourceTitle}
                className="inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <span className="min-w-0 truncate">{ev.sourceTitle}</span>
                <ExternalLink className="size-3 shrink-0" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}
