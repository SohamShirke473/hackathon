import { useRef, useState } from "react";
import { useAuth } from "@clerk/react";
import {
  ArrowRight,
  CircleHelp,
  Clock,
  Landmark,
  Loader2,
  Map,
  Search,
  Sparkles,
  ShieldCheck,
  TreePine,
} from "lucide-react";
import { Link, useNavigate } from "react-router";
import { cn } from "cn";
import { Button, buttonVariants } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Progress } from "@/components/ui/progress.tsx";
import { Separator } from "@/components/ui/separator.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { useCreatePlan, usePlans } from "@/features/plans/hooks.ts";
import { timeAgo } from "@/features/plans/plan-view.ts";
import type { PlanSummary } from "@/lib/api/types.ts";

const STEPS = [
  {
    number: "01",
    icon: Sparkles,
    title: "Describe",
    body: "Tell us what you want to do, in simple language.",
  },
  {
    number: "02",
    icon: CircleHelp,
    title: "Clarify",
    body: "Answer a few questions that change your roadmap.",
  },
  {
    number: "03",
    icon: Map,
    title: "Build route",
    body: "We find requirements, check dependencies and add sources.",
  },
  {
    number: "04",
    icon: ArrowRight,
    title: "Act",
    body: "Follow the steps, track progress and be prepared.",
  },
];

function BuildingIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative flex h-40 w-56 items-end justify-center", className)}>
      <div className="absolute inset-0 rounded-full bg-primary/10 blur-2xl" />
      <TreePine className="absolute bottom-2 left-4 h-16 w-16 text-primary/25" strokeWidth={1.25} />
      <TreePine className="absolute right-6 bottom-0 h-11 w-11 text-primary/20" strokeWidth={1.25} />
      <Landmark className="relative h-32 w-32 text-foreground/80" strokeWidth={1.1} />
    </div>
  );
}

function isPending(plan: PlanSummary): boolean {
  if (plan.state === "draft") return true;
  const percent = plan.progress?.percent;
  return percent != null && percent < 100;
}

function ContinueWorkingSection() {
  const { isLoaded, isSignedIn } = useAuth();
  const plans = usePlans(Boolean(isLoaded && isSignedIn));

  if (!isLoaded || !isSignedIn) return null;
  if (plans.isPending)
    return (
      <section className="mt-16">
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
      </section>
    );
  if (plans.isError) return null;

  const pending = plans.data.data
    .filter(isPending)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 3);
  if (!pending.length) return null;

  return (
    <section className="mt-16">
      <Separator className="mb-8" />
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <Clock className="h-5 w-5 text-primary" />
            Continue where you left off
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Pick up a roadmap that still needs work.</p>
        </div>
        <Link to="/plans" className="text-sm font-medium text-primary hover:underline">
          View all
        </Link>
      </div>
      <ul className="mt-4 grid gap-4 sm:grid-cols-3">
        {pending.map((plan) => {
          const percent = plan.progress?.percent ?? 0;
          const total = plan.progress?.total ?? 0;
          return (
            <li key={plan.id} className="rounded-xl border bg-card p-6 transition-shadow hover:shadow-md">
              <p className="text-xs text-muted-foreground">
                {plan.state === "draft"
                  ? plan.activeRunId
                    ? "Researching…"
                    : "Not ready yet"
                  : (plan.procedureTitle ?? "In progress")}
              </p>
              <h3 className="mt-0.5 truncate font-semibold leading-snug">{plan.title}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">Updated {timeAgo(plan.updatedAt)}</p>

              <div className="mt-4 flex items-center gap-6">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="font-medium text-muted-foreground">Track progress</span>
                    <span className="text-muted-foreground tabular-nums">{percent}%</span>
                  </div>
                  <Progress
                    value={percent}
                    aria-label={`${plan.title} progress`}
                    className="mt-1.5 [&_[data-slot=progress-track]]:h-1.5"
                  />
                  <p className="mt-1 text-[0.7rem] text-muted-foreground">
                    {total > 0 ? `${plan.progress?.completed ?? 0} of ${total} steps done` : "Awaiting roadmap"}
                  </p>
                </div>
                <Link to={`/plans/${plan.id}`} className={buttonVariants({ className: "shrink-0 gap-1" })}>
                  Continue
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function HomePage() {
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Same Idempotency-Key when retrying the same input; a new one when the input changes.
  const attempt = useRef<{ key: string; input: string } | null>(null);
  const createPlan = useCreatePlan();
  const navigate = useNavigate();

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    if (!q) {
      setError("Describe what you're trying to do. For example: “I want to register a small business in Mumbai.”");
      return;
    }
    if (attempt.current?.input !== q) attempt.current = { key: crypto.randomUUID(), input: q };

    createPlan.mutate(
      { query: q, idempotencyKey: attempt.current.key },
      {
        onSuccess: (plan) => navigate(`/plans/${plan.id}`),
        onError: (e) => setError(e.message || "We couldn’t build that roadmap. Please try again."),
      },
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10">
      <section className="relative overflow-hidden rounded-2xl border bg-card p-8 sm:p-10">
        <div className="grid gap-8 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-accent/60 px-3 py-1 text-xs font-medium text-accent-foreground">
              <Sparkles className="h-3.5 w-3.5" />
              Civic Autopilot AI Navigator
            </span>
            <h1 className="mt-5 text-4xl font-bold tracking-tight text-balance sm:text-5xl">
              Navigate government procedures with <span className="text-primary">clarity.</span>
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-pretty text-muted-foreground">
              Turn complicated government processes into clear, step-by-step roadmaps backed by verified official
              source evidence.
            </p>
            <Separator className="mt-6 max-w-xs" />
            <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 shrink-0 text-success" />
              Evidence-backed routes with official source citations &amp; real-time readiness.
            </p>
          </div>
          <BuildingIllustration className="mx-auto hidden sm:flex" />
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold">What procedure are you looking to navigate today?</h2>
        <form onSubmit={handleSubmit} noValidate className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setError(null);
              }}
              placeholder="What are you trying to do?"
              aria-label="What procedure are you looking to navigate today?"
              aria-invalid={Boolean(error) || undefined}
              className="h-12 pl-10 text-base"
            />
          </div>
          <Button type="submit" disabled={createPlan.isPending} className="h-12 gap-1.5 px-5 text-base sm:w-auto">
            {createPlan.isPending && <Loader2 className="animate-spin" />}
            Build Roadmap
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>
        {error ? (
          <p role="alert" className="mt-2 text-sm font-medium text-destructive">
            {error}
          </p>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">e.g. I want to register a small business in Mumbai</p>
        )}
      </section>

      <ContinueWorkingSection />

      <section className="mt-16 text-center">
        <h2 className="text-2xl font-bold tracking-tight">How it works</h2>
        <p className="mt-1 text-muted-foreground">Four simple steps from description to completion.</p>
        <div className="mt-8 grid gap-4 text-left sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(({ number, icon: Icon, title, body }) => (
            <div key={number} className="relative rounded-xl border bg-card p-5">
              <span className="text-3xl font-bold text-muted-foreground/25">{number}</span>
              <span className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <Icon className="h-4 w-4" />
              </span>
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
