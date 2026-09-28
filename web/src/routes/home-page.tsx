import { useRef, useState } from "react";
import { useAuth, useClerk } from "@clerk/react";
import {
  ArrowRight,
  CircleHelp,
  Clock,
  Loader2,
  Map,
  Mic,
  MicOff,
  Search,
  Sparkles,
  ShieldCheck,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { Button, buttonVariants } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Progress } from "@/components/ui/progress.tsx";
import { Separator } from "@/components/ui/separator.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { useCreatePlan, usePlans } from "@/features/plans/hooks.ts";
import { timeAgo } from "@/features/plans/plan-view.ts";
import type { PlanSummary } from "@/lib/api/types.ts";
import { useSpeechRecognition } from "@/hooks/use-speech-recognition.ts";
import homeHeroSection from "@/assets/home_hero_section.png";

const STEPS = [
  { number: "01", icon: Sparkles, key: "describe" as const },
  { number: "02", icon: CircleHelp, key: "clarify" as const },
  { number: "03", icon: Map, key: "buildRoute" as const },
  { number: "04", icon: ArrowRight, key: "act" as const },
];

function isPending(plan: PlanSummary): boolean {
  if (plan.state === "draft") return true;
  const percent = plan.progress?.percent;
  return percent != null && percent < 100;
}

function ContinueWorkingSection() {
  const { t } = useTranslation();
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
            {t("home.continueSection.heading")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("home.continueSection.subheading")}</p>
        </div>
        <Link to="/plans" className="text-sm font-medium text-primary hover:underline">
          {t("home.continueSection.viewAll")}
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
                    ? t("home.continueSection.researching")
                    : t("home.continueSection.notReady")
                  : (plan.procedureTitle ?? t("home.continueSection.inProgress"))}
              </p>
              <h3 className="mt-0.5 truncate font-semibold leading-snug">{plan.title}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t("home.continueSection.updated", { time: timeAgo(plan.updatedAt) })}
              </p>

              <div className="mt-4 flex items-center gap-6">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="font-medium text-muted-foreground">
                      {t("home.continueSection.trackProgress")}
                    </span>
                    <span className="text-muted-foreground tabular-nums">{percent}%</span>
                  </div>
                  <Progress
                    value={percent}
                    aria-label={`${plan.title} progress`}
                    className="mt-1.5 [&_[data-slot=progress-track]]:h-1.5"
                  />
                  <p className="mt-1 text-[0.7rem] text-muted-foreground">
                    {total > 0
                      ? t("home.continueSection.stepsDone", { completed: plan.progress?.completed ?? 0, total })
                      : t("home.continueSection.awaitingRoadmap")}
                  </p>
                </div>
                <Link to={`/plans/${plan.id}`} className={buttonVariants({ className: "shrink-0 gap-1" })}>
                  {t("home.continueSection.continueCta")}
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
  const { isLoaded, isSignedIn } = useAuth();
  const { openSignIn } = useClerk();
  const { t, i18n } = useTranslation();
  const speechLocale =
    { en: "en-US", hi: "hi-IN", mr: "mr-IN" }[
      i18n.language?.split("-")[0] ?? "en"
    ] ?? "en-US";
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Same Idempotency-Key when retrying the same input; a new one when the input changes.
  const attempt = useRef<{ key: string; input: string } | null>(null);
  const createPlan = useCreatePlan();
  const navigate = useNavigate();
  const recognition = useSpeechRecognition(speechLocale, (transcript) => {
    setQuery(transcript);
    setError(null);
  });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    if (!q) {
      setError(t("home.errorEmpty"));
      return;
    }
    if (!isLoaded) return;
    if (!isSignedIn) {
      // The modal keeps the entered request in place for submission after sign-in.
      recognition.stop();
      void openSignIn();
      return;
    }
    if (attempt.current?.input !== q) attempt.current = { key: crypto.randomUUID(), input: q };

    createPlan.mutate(
      { query: q, idempotencyKey: attempt.current.key },
      {
        onSuccess: (plan) => navigate(`/plans/${plan.id}`),
        onError: (e) => setError(e.message || t("home.errorGeneric")),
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
              {t("home.badge")}
            </span>
            <h1 className="mt-5 text-4xl font-bold tracking-tight text-balance sm:text-5xl">
              {t("home.titlePrefix")} <span className="text-primary">{t("home.titleHighlight")}</span>
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-pretty text-muted-foreground">
              {t("home.subtitle")}
            </p>
            <Separator className="mt-6 max-w-xs" />
            <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 shrink-0 text-success" />
              {t("home.evidenceNote")}
            </p>
          </div>
          <img
            src={homeHeroSection}
            alt=""
            aria-hidden="true"
            className="mx-auto hidden h-60 w-110 object-contain sm:flex"
          />
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold">{t("home.searchQuestion")}</h2>
        <form onSubmit={handleSubmit} noValidate className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setError(null);
              }}
              placeholder={t("home.searchPlaceholder")}
              aria-label={t("home.searchQuestion")}
              aria-invalid={Boolean(error) || undefined}
              className="h-12 pr-12 pl-10 text-base"
            />
            {recognition.supported && (
              <Button
                type="button"
                variant={recognition.listening ? "default" : "ghost"}
                size="icon"
                className="absolute top-1/2 right-1.5 size-9 -translate-y-1/2"
                disabled={createPlan.isPending}
                aria-pressed={recognition.listening}
                aria-label={
                  recognition.listening ? "Stop voice input" : "Start voice input"
                }
                onClick={() =>
                  recognition.listening ? recognition.stop() : recognition.start()
                }
              >
                {recognition.listening ? <MicOff className="animate-pulse" /> : <Mic />}
              </Button>
            )}
          </div>
          <Button type="submit" disabled={!isLoaded || createPlan.isPending} className="h-12 gap-1.5 px-5 text-base sm:w-auto">
            {createPlan.isPending && <Loader2 className="animate-spin" />}
            {t("home.submitButton")}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>
        {error || recognition.error ? (
          <p role="alert" className="mt-2 text-sm font-medium text-destructive">
            {error ?? `Voice input failed (${recognition.error}).`}
          </p>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">{t("home.exampleHint")}</p>
        )}
      </section>

      <ContinueWorkingSection />

      <section className="mt-16 text-center">
        <h2 className="text-2xl font-bold tracking-tight">{t("home.howItWorks.heading")}</h2>
        <p className="mt-1 text-muted-foreground">{t("home.howItWorks.subheading")}</p>
        <div className="mt-8 grid gap-4 text-left sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(({ number, icon: Icon, key }) => (
            <div key={number} className="relative rounded-xl border bg-card p-5">
              <span className="text-3xl font-bold text-muted-foreground/25">{number}</span>
              <span className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <Icon className="h-4 w-4" />
              </span>
              <h3 className="mt-3 font-semibold">{t(`home.howItWorks.${key}.title`)}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                {t(`home.howItWorks.${key}.body`)}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
