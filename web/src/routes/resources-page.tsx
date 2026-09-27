import { useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock3,
  ExternalLink,
  FileText,
  HelpCircle,
  History,
  Landmark,
  Search,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router";
import { buttonVariants } from "@/components/ui/button.tsx";
import resourceHeroSection from "@/assets/resource_hero_section.png";

type Portal = {
  id: string;
  name: string;
  organization: string;
  description: string;
  category: string;
  keywords: string[];
  searchTerms: string[];
  url: string;
};

type UsefulResource = {
  id: string;
  title: string;
  description: string;
  category: string;
  url: string;
};

const USEFUL_RESOURCES: UsefulResource[] = [
  {
    id: "business-maharashtra",
    title: "Starting a Business in Maharashtra",
    description:
      "Use the Maharashtra single-window portal to explore applicable business and industrial approvals.",
    category: "Business",
    url: "https://maitri.mahaonline.gov.in/",
  },
  {
    id: "bmc-civic",
    title: "BMC Civic Services",
    description:
      "Access municipal services, information and citizen-facing facilities provided by BMC.",
    category: "Municipal",
    url: "https://portal.mcgm.gov.in/",
  },
  {
    id: "msme-registration",
    title: "MSME Registration Guide",
    description:
      "Access the official Udyam Registration portal for MSME registration.",
    category: "Business",
    url: "https://udyamregistration.gov.in/",
  },
];

const PORTALS: Portal[] = [
  {
    id: "maitri",
    name: "Maharashtra Industry Single Window",
    organization: "MAITRI",
    description:
      "Official portal for industrial, business and investment-related approvals in Maharashtra.",
    category: "Business",
    keywords: ["business", "industry", "approvals", "maharashtra"],
    searchTerms: [
      "business registration",
      "industrial approval",
      "business approvals",
      "industry",
    ],
    url: "https://maitri.mahaonline.gov.in/",
  },
  {
    id: "mcgm",
    name: "BMC Public Portal",
    organization: "MCGM",
    description:
      "Municipal Corporation of Greater Mumbai portal for civic services and local government information.",
    category: "Municipal",
    keywords: [
      "bmc",
      "mcgm",
      "municipal",
      "civic",
      "mumbai",
      "trade license",
      "trade licence",
      "building plan",
      "property tax",
      "municipal license",
    ],
    searchTerms: [
      "trade license",
      "trade licence",
      "property tax",
      "building plan",
      "civic services",
      "municipal services",
    ],
    url: "https://portal.mcgm.gov.in/",
  },
  {
    id: "udyam",
    name: "Udyam Registration",
    organization: "Ministry of MSME",
    description:
      "Government of India portal for registration of Micro, Small and Medium Enterprises.",
    category: "Business",
    keywords: ["udyam", "msme", "registration", "business"],
    searchTerms: [
      "business registration",
      "msme registration",
      "enterprise registration",
      "micro small medium enterprise",
    ],
    url: "https://udyamregistration.gov.in/",
  },
  {
    id: "fssai",
    name: "FSSAI Food Safety Portal",
    organization: "FSSAI",
    description:
      "Food Safety and Compliance System for food business operators and related applications.",
    category: "Food",
    keywords: ["fssai", "food", "license", "registration"],
    searchTerms: [
      "food license",
      "food licence",
      "food registration",
      "food business",
      "fssai registration",
    ],
    url: "https://foscos.fssai.gov.in/",
  },
];

const RECENTLY_VIEWED = [
  {
    id: "maitri",
    title: "Maharashtra Industry Single Window",
    category: "Business",
    time: "Recently viewed",
    url: "https://maitri.mahaonline.gov.in/",
  },
  {
    id: "mcgm",
    title: "BMC Public Portal",
    category: "Municipal",
    time: "Recently viewed",
    url: "https://portal.mcgm.gov.in/",
  },
  {
    id: "udyam",
    title: "Udyam Registration",
    category: "Business",
    time: "Recently viewed",
    url: "https://udyamregistration.gov.in/",
  },
];

const POPULAR_SEARCHES = [
  "Business Registration",
  "Trade License",
  "Building Plan",
  "Food License",
  "Property Tax",
];

const FAQS = [
  {
    question: "How does CivicPath extract official procedure steps?",
    answer:
      "CivicPath processes published government sources and portal information into structured guidance. The resulting roadmap is intended to help citizens navigate the available information while retaining links to the underlying sources.",
  },
  {
    question: "Are these roadmaps official legal guarantees?",
    answer:
      "No. CivicPath roadmaps are intended for citizen preparation and navigation. Final requirements, decisions and approvals remain with the respective government authority.",
  },
  {
    question: "What should I do if a government requirement has changed recently?",
    answer:
      "Use the direct official portal linked from the relevant resource and verify the current requirement there. If you are using an active CivicPath roadmap, you can also use the available help or stuck flow to flag conflicting information.",
  },
];

function matchesSearch(
  value: string,
  query: string,
): boolean {
  return value.toLowerCase().includes(query.toLowerCase());
}

export function ResourcesPage() {
  const [search, setSearch] = useState("");
  const [openFaq, setOpenFaq] = useState<string | null>(null);

  const normalizedSearch = search.trim().toLowerCase();

  const filteredPortals = useMemo(() => {
    const results = !normalizedSearch
      ? PORTALS
      : PORTALS.filter((portal) =>
        [
          portal.name,
          portal.organization,
          portal.description,
          portal.category,
          ...portal.keywords,
          ...portal.searchTerms,
        ].some((value) => matchesSearch(value, normalizedSearch)),
      );

    return results.slice(0, 3);
  }, [normalizedSearch]);

  const filteredResources = useMemo(() => {
    const results = !normalizedSearch
      ? USEFUL_RESOURCES
      : USEFUL_RESOURCES.filter((resource) =>
        [
          resource.title,
          resource.description,
          resource.category,
        ].some((value) => matchesSearch(value, normalizedSearch)),
      );

    return results.slice(0, 3);
  }, [normalizedSearch]);

  const hasResults =
    filteredPortals.length > 0 || filteredResources.length > 0;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-14 pt-6 sm:px-6 sm:pt-8 lg:px-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl border bg-card">
        <div className="grid min-h-[310px] items-center gap-8 px-6 py-8 sm:px-8 lg:grid-cols-[1fr_380px] lg:px-10">
          <div className="relative z-10 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full border bg-accent/60 px-3 py-1 text-xs font-medium text-accent-foreground">
              <BookOpen className="h-3.5 w-3.5" />
              Knowledge &amp; Portals
            </div>

            <h1 className="mt-4 text-3xl font-bold tracking-tight text-balance sm:text-4xl">
              Citizen Resources &amp; Portals
            </h1>

            <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
              Find official government portals, civic services and useful
              resources in one place.
            </p>

            {/* Search */}
            <div className="relative mt-6 max-w-2xl">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search portals, services or keywords..."
                aria-label="Search citizen resources"
                className="h-12 w-full rounded-xl border bg-background pl-11 pr-16 text-sm outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/15"
              />

              <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground sm:block">
                Ctrl K
              </kbd>
            </div>

            {/* Popular searches */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-[11px] font-medium text-muted-foreground">
                Popular:
              </span>

              {POPULAR_SEARCHES.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setSearch(item)}
                  className="rounded-full border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          {/* Supplied transparent illustration */}
          <div className="pointer-events-none absolute bottom-0 right-0 hidden w-[360px] lg:block">
            <img
              src={resourceHeroSection}
              alt=""
              aria-hidden="true"
              className="h-50 w-full object-contain"
            />
          </div>
        </div>
      </section>

      {/* Trust indicator */}
      <section className="mt-5 flex items-center gap-3 rounded-xl border border-success/20 bg-success/5 px-4 py-3.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-success/10">
          <ShieldCheck className="h-5 w-5 text-success" />
        </div>

        <div>
          <p className="text-sm font-semibold">
            Official-source links
          </p>
          <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
            CivicPath links to publicly available government portals. Always
            verify current requirements on the destination portal.
          </p>
        </div>
      </section>

      {/* Quick Access */}
      <section className="mt-10">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Quick access
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight">
              Popular Portals
            </h2>
          </div>

          <span className="hidden text-xs text-muted-foreground sm:block">
            {filteredPortals.length} {filteredPortals.length === 1 ? "portal" : "portals"}
          </span>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {filteredPortals.map((portal) => (
            <a
              key={portal.id}
              href={portal.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex min-h-[220px] flex-col rounded-xl border bg-card p-4 transition duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/8 text-primary">
                  <Landmark className="h-4.5 w-4.5" />
                </div>

                <span className="inline-flex items-center gap-1 rounded-full border bg-success/5 px-2 py-1 text-[10px] font-medium text-success">
                  <CheckCircle2 className="h-3 w-3" />
                  Official
                </span>
              </div>

              <div className="mt-4">
                <p className="text-[11px] font-medium text-muted-foreground">
                  {portal.organization}
                </p>

                <h3 className="mt-1 text-sm font-semibold leading-5 text-balance">
                  {portal.name}
                </h3>

                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  {portal.description}
                </p>
              </div>

              <div className="mt-auto flex items-center gap-1.5 pt-5 text-xs font-semibold text-primary">
                Visit Portal
                <ExternalLink className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </div>
            </a>
          ))}
        </div>
      </section>

      {/* Search empty state */}
      {!hasResults && (
        <section className="mt-6 rounded-xl border border-dashed bg-card px-6 py-10 text-center">
          <Search className="mx-auto h-7 w-7 text-muted-foreground" />
          <h3 className="mt-3 text-sm font-semibold">
            No resources found
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-muted-foreground">
            Try a different service, organization or keyword.
          </p>

          <button
            type="button"
            onClick={() => setSearch("")}
            className="mt-4 text-xs font-semibold text-primary hover:underline"
          >
            Clear search
          </button>
        </section>
      )}

      {/* Lower content */}
      {hasResults && (
        <section className="mt-10 grid gap-5 lg:grid-cols-[1fr_1fr_0.9fr]">
          {/* Recently viewed */}
          <div className="rounded-xl border bg-card p-5">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold">
                Recently Viewed
              </h2>
            </div>

            <div className="mt-4 divide-y">
              {RECENTLY_VIEWED.map((resource) => (
                <a
                  key={resource.id}
                  href={resource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <Clock3 className="h-3.5 w-3.5 text-muted-foreground" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">
                      {resource.title}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      {resource.category} · {resource.time}
                    </p>
                  </div>

                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                </a>
              ))}
            </div>
          </div>

          {/* Useful resources */}
          <div className="rounded-xl border bg-card p-5">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold">
                Useful Resources
              </h2>
            </div>

            <div className="mt-4 space-y-1">
              {filteredResources.slice(0, 3).map((resource) => (
                <a
                  key={resource.id}
                  href={resource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-start gap-3 rounded-lg px-2 py-3 transition hover:bg-muted/60"
                >
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/8">
                    <FileText className="h-3.5 w-3.5 text-primary" />
                  </div>

                  <div className="min-w-0">
                    <p className="text-xs font-semibold">
                      {resource.title}
                    </p>
                    <p className="mt-1 text-[11px] leading-4.5 text-muted-foreground">
                      {resource.description}
                    </p>
                  </div>

                  <ExternalLink className="mt-1 h-3 w-3 shrink-0 text-muted-foreground group-hover:text-primary" />
                </a>
              ))}
            </div>
          </div>

          {/* Need more help */}
          <div className="flex flex-col rounded-xl border border-primary/10 bg-primary/[0.035] p-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
              <HelpCircle className="h-5 w-5 text-primary" />
            </div>

            <h2 className="mt-4 text-sm font-semibold">
              Can&apos;t find what you&apos;re looking for?
            </h2>

            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Use CivicPath&apos;s navigator to describe your task and get
              a personalized step-by-step roadmap.
            </p>

            <Link
              to="/explore-page"
              className={buttonVariants({
                size: "sm",
                className: "mt-auto w-full gap-1.5",
              })}
            >
              Go to Explorer
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>
      )}

      {/* FAQ */}
      <section className="mt-12">
        <div className="flex items-end gap-3">
          <HelpCircle className="mb-0.5 h-5 w-5 text-primary" />

          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Need to know
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight">
              Frequently Asked Questions
            </h2>
          </div>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border bg-card">
          {FAQS.map((faq, index) => {
            const isOpen = openFaq === faq.question;

            return (
              <div
                key={faq.question}
                className={index !== FAQS.length - 1 ? "border-b" : ""}
              >
                <button
                  type="button"
                  onClick={() =>
                    setOpenFaq(isOpen ? null : faq.question)
                  }
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-muted/40"
                >
                  <span className="text-sm font-semibold">
                    {faq.question}
                  </span>

                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""
                      }`}
                  />
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 pr-12">
                    <p className="text-sm leading-6 text-muted-foreground">
                      {faq.answer}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom note */}
      <div className="mt-7 flex items-start gap-2 text-[11px] leading-5 text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <p>
          CivicPath is a navigation and information layer. Government
          portals remain the authoritative destination for current
          requirements, submissions and approvals.
        </p>
      </div>
    </main>
  );
}