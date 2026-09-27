import type { ReactNode } from "react";
import { BookOpen, CheckCircle2, HelpCircle, SquareArrowOutUpRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button.tsx";

type Portal = {
  id: string;
  name: string;
  description: ReactNode;
  url: string;
};

const PORTALS: Portal[] = [
  {
    id: "maitri",
    name: "Maharashtra Industry Single Window (Maitri)",
    description: "Official portal for industrial & business approvals in Maharashtra.",
    url: "https://maitri.mahaonline.gov.in/",
  },
  {
    id: "mcgm",
    name: "BMC Public Portal (MCGM)",
    description: "Municipal Corporation of Greater Mumbai official civic services portal.",
    url: "https://portal.mcgm.gov.in/",
  },
  {
    id: "udyam",
    name: "Udyam Registration (MSME)",
    description: (
      <>
        <a
          href="https://udyamregistration.gov.in/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Government
        </a>{" "}
        of India central portal for micro, small, and medium enterprise registration.
      </>
    ),
    url: "https://udyamregistration.gov.in/",
  },
  {
    id: "fssai",
    name: "FSSAI Food Safety Portal",
    description: "Food Safety and Compliance System for food business operators.",
    url: "https://foscos.fssai.gov.in/",
  },
];

const FAQS: Array<{ question: string; answer: ReactNode }> = [
  {
    question: "How does CivicPath extract official procedure steps?",
    answer:
      "CivicPath AI processes published government gazettes, department rules, and portal guidelines into source-grounded dependency graphs with exact evidence excerpts.",
  },
  {
    question: "Are these roadmaps official legal guarantees?",
    answer: "Roadmaps are synthesized for citizen preparation and navigation. Final approval always rests with the respective government authority.",
  },
  {
    question: "What should I do if a government requirement has changed recently?",
    answer: (
      <>
        Use the “I’m Stuck — Get Help” button on your active roadmap workspace to flag conflicting information, or
        view direct links to the official portal.
      </>
    ),
  },
];

export function ResourcesPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10">
      <span className="inline-flex items-center gap-1.5 rounded-full border bg-accent/60 px-3 py-1 text-xs font-medium text-accent-foreground">
        <BookOpen className="h-3.5 w-3.5" />
        Knowledge &amp; Portals
      </span>
      <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Citizen Resources &amp; Portals</h1>
      <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
        Direct links to verified government portals, evidence documentation rules, and citizen guides.
      </p>

      <h2 className="mt-10 flex items-center gap-2 text-lg font-semibold">
        <CheckCircle2 className="h-5 w-5 text-success" />
        Official Government Portals
      </h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {PORTALS.map((portal) => (
          <div key={portal.id} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-semibold text-balance">{portal.name}</h3>
              <span className="inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[0.65rem] font-medium text-muted-foreground">
                Official Portal
              </span>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">{portal.description}</p>
            <a
              href={portal.url}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", size: "sm", className: "mt-1 w-fit gap-1.5" })}
            >
              Visit Portal
              <SquareArrowOutUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
        ))}
      </div>

      <h2 className="mt-10 flex items-center gap-2 text-lg font-semibold">
        <HelpCircle className="h-5 w-5 text-primary" />
        Frequently Asked Questions
      </h2>
      <div className="mt-4 grid gap-3">
        {FAQS.map((faq) => (
          <div key={faq.question} className="flex gap-3 rounded-xl border bg-card p-5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div>
              <h3 className="font-semibold">{faq.question}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{faq.answer}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
