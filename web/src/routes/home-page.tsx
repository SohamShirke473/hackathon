import { ArrowRight, BookOpen, GitBranch, ListChecks } from "lucide-react";
import { Link } from "react-router";

const FEATURES = [
  {
    icon: GitBranch,
    title: "See the order of things",
    body: "Follow prerequisites, work you can do in parallel, and documents that can stand in for each other.",
  },
  {
    icon: ListChecks,
    title: "Track your preparation",
    body: "Tick steps off as you go and watch the next ones unlock. This is your checklist, not an official application.",
  },
  {
    icon: BookOpen,
    title: "Check the source",
    body: "Every step links to the regulation or circular it comes from, so you can verify it yourself.",
  },
];

export function HomePage() {
  return (
    <div className="mx-auto flex min-h-[calc(100svh-3.5rem)] w-full max-w-6xl flex-col justify-center px-6 py-16">
      <section className="max-w-3xl">
        <p className="inline-flex items-center rounded-full border bg-muted/50 px-3 py-1 text-xs font-medium text-muted-foreground">
          Mumbai · Building approval guide
        </p>
        <h1 className="mt-5 text-4xl font-bold tracking-tight text-balance sm:text-6xl">
          Make sense of every step in your building approval.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-pretty text-muted-foreground">
          See what you can prepare now, what is waiting on another document, and which requirements depend on your
          project.
        </p>
        <Link
          to="/roadmap"
          className="mt-8 inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          Open the roadmap
          <ArrowRight className="h-4 w-4" />
        </Link>
      </section>

      <section className="mt-16 grid gap-4 sm:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, body }) => (
          <div key={title} className="rounded-xl border bg-card p-5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Icon className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-semibold">{title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
