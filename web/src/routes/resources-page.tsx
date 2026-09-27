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
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { buttonVariants } from "@/components/ui/button.tsx";
import resourceHeroSection from "@/assets/resource_hero_section.png";

type PortalKey = "maitri" | "mcgm" | "udyam" | "fssai";
type UsefulResourceKey = "businessMaharashtra" | "bmcCivic" | "msmeRegistration";
type FaqKey = "extraction" | "legal" | "changed";

const PORTAL_META: Record<PortalKey, { categoryKey: "business" | "municipal" | "food"; url: string }> = {
  maitri: { categoryKey: "business", url: "https://maitri.mahaonline.gov.in/" },
  mcgm: { categoryKey: "municipal", url: "https://portal.mcgm.gov.in/" },
  udyam: { categoryKey: "business", url: "https://udyamregistration.gov.in/" },
  fssai: { categoryKey: "food", url: "https://foscos.fssai.gov.in/" },
};
const PORTAL_SEARCH_KEYWORDS: Record<PortalKey, string[]> = {
  maitri: ["business", "industry", "approvals", "maharashtra", "business registration", "industrial approval"],
  mcgm: [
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
  udyam: ["udyam", "msme", "registration", "business", "business registration", "msme registration"],
  fssai: ["fssai", "food", "license", "registration", "food license", "food licence"],
};

const USEFUL_RESOURCE_META: Record<UsefulResourceKey, { categoryKey: "business" | "municipal" | "food"; url: string }> = {
  businessMaharashtra: { categoryKey: "business", url: "https://maitri.mahaonline.gov.in/" },
  bmcCivic: { categoryKey: "municipal", url: "https://portal.mcgm.gov.in/" },
  msmeRegistration: { categoryKey: "business", url: "https://udyamregistration.gov.in/" },
};

const RECENTLY_VIEWED: PortalKey[] = ["maitri", "mcgm", "udyam"];
const POPULAR_SEARCH_KEYS = ["businessRegistration", "tradeLicense", "buildingPlan", "foodLicense", "propertyTax"] as const;
const FAQ_KEYS: FaqKey[] = ["extraction", "legal", "changed"];

function matchesSearch(value: string, query: string): boolean {
  return value.toLowerCase().includes(query.toLowerCase());
}

export function ResourcesPage() {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [openFaq, setOpenFaq] = useState<string | null>(null);

  const normalizedSearch = search.trim().toLowerCase();

  const portalKeys = Object.keys(PORTAL_META) as PortalKey[];
  const usefulResourceKeys = Object.keys(USEFUL_RESOURCE_META) as UsefulResourceKey[];

  const filteredPortals = useMemo(() => {
    const results = !normalizedSearch
      ? portalKeys
      : portalKeys.filter((key) =>
          [
            t(`resources.portals.${key}.name`),
            t(`resources.portals.${key}.description`),
            t(`resources.categoryNames.${PORTAL_META[key].categoryKey}`),
            ...PORTAL_SEARCH_KEYWORDS[key],
          ].some((value) => matchesSearch(value, normalizedSearch)),
        );

    return results.slice(0, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedSearch, t]);

  const filteredResources = useMemo(() => {
    const results = !normalizedSearch
      ? usefulResourceKeys
      : usefulResourceKeys.filter((key) =>
          [
            t(`resources.usefulResourceItems.${key}.title`),
            t(`resources.usefulResourceItems.${key}.description`),
            t(`resources.categoryNames.${USEFUL_RESOURCE_META[key].categoryKey}`),
          ].some((value) => matchesSearch(value, normalizedSearch)),
        );

    return results.slice(0, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedSearch, t]);

  const hasResults = filteredPortals.length > 0 || filteredResources.length > 0;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-14 pt-6 sm:px-6 sm:pt-8 lg:px-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl border bg-card">
        <div className="grid min-h-[310px] items-center gap-8 px-6 py-8 sm:px-8 lg:grid-cols-[1fr_380px] lg:px-10">
          <div className="relative z-10 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full border bg-accent/60 px-3 py-1 text-xs font-medium text-accent-foreground">
              <BookOpen className="h-3.5 w-3.5" />
              {t("resources.badge")}
            </div>

            <h1 className="mt-4 text-3xl font-bold tracking-tight text-balance sm:text-4xl">{t("resources.title")}</h1>

            <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
              {t("resources.subtitle")}
            </p>

            {/* Search */}
            <div className="relative mt-6 max-w-2xl">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("resources.searchPlaceholder")}
                aria-label={t("resources.searchAriaLabel")}
                className="h-12 w-full rounded-xl border bg-background pl-11 pr-16 text-sm outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/15"
              />

              <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground sm:block">
                Ctrl K
              </kbd>
            </div>

            {/* Popular searches */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-[11px] font-medium text-muted-foreground">{t("resources.popular")}</span>

              {POPULAR_SEARCH_KEYS.map((key) => {
                const label = t(`resources.popularSearches.${key}`);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSearch(label)}
                    className="rounded-full border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Supplied transparent illustration */}
          <div className="pointer-events-none absolute bottom-0 right-0 hidden w-[360px] lg:block">
            <img src={resourceHeroSection} alt="" aria-hidden="true" className="h-50 w-full object-contain" />
          </div>
        </div>
      </section>

      {/* Trust indicator */}
      <section className="mt-5 flex items-center gap-3 rounded-xl border border-success/20 bg-success/5 px-4 py-3.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-success/10">
          <ShieldCheck className="h-5 w-5 text-success" />
        </div>

        <div>
          <p className="text-sm font-semibold">{t("resources.trustTitle")}</p>
          <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{t("resources.trustBody")}</p>
        </div>
      </section>

      {/* Quick Access */}
      <section className="mt-10">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {t("resources.quickAccess")}
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight">{t("resources.popularPortals")}</h2>
          </div>

          <span className="hidden text-xs text-muted-foreground sm:block">
            {t("resources.portalCount", { count: filteredPortals.length })}
          </span>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {filteredPortals.map((key) => (
            <a
              key={key}
              href={PORTAL_META[key].url}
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
                  {t("resources.official")}
                </span>
              </div>

              <div className="mt-4">
                <p className="text-[11px] font-medium text-muted-foreground">
                  {t(`resources.categoryNames.${PORTAL_META[key].categoryKey}`)}
                </p>

                <h3 className="mt-1 text-sm font-semibold leading-5 text-balance">
                  {t(`resources.portals.${key}.name`)}
                </h3>

                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  {t(`resources.portals.${key}.description`)}
                </p>
              </div>

              <div className="mt-auto flex items-center gap-1.5 pt-5 text-xs font-semibold text-primary">
                {t("resources.visitPortal")}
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
          <h3 className="mt-3 text-sm font-semibold">{t("resources.noResultsTitle")}</h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-muted-foreground">{t("resources.noResultsBody")}</p>

          <button
            type="button"
            onClick={() => setSearch("")}
            className="mt-4 text-xs font-semibold text-primary hover:underline"
          >
            {t("resources.clearSearch")}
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
              <h2 className="text-sm font-semibold">{t("resources.recentlyViewed")}</h2>
            </div>

            <div className="mt-4 divide-y">
              {RECENTLY_VIEWED.map((key) => (
                <a
                  key={key}
                  href={PORTAL_META[key].url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <Clock3 className="h-3.5 w-3.5 text-muted-foreground" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{t(`resources.portals.${key}.name`)}</p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      {t(`resources.categoryNames.${PORTAL_META[key].categoryKey}`)} · {t("resources.recentlyViewedTime")}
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
              <h2 className="text-sm font-semibold">{t("resources.usefulResources")}</h2>
            </div>

            <div className="mt-4 space-y-1">
              {filteredResources.slice(0, 3).map((key) => (
                <a
                  key={key}
                  href={USEFUL_RESOURCE_META[key].url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-start gap-3 rounded-lg px-2 py-3 transition hover:bg-muted/60"
                >
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/8">
                    <FileText className="h-3.5 w-3.5 text-primary" />
                  </div>

                  <div className="min-w-0">
                    <p className="text-xs font-semibold">{t(`resources.usefulResourceItems.${key}.title`)}</p>
                    <p className="mt-1 text-[11px] leading-4.5 text-muted-foreground">
                      {t(`resources.usefulResourceItems.${key}.description`)}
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

            <h2 className="mt-4 text-sm font-semibold">{t("resources.needHelpTitle")}</h2>

            <p className="mt-2 text-xs leading-5 text-muted-foreground">{t("resources.needHelpBody")}</p>

            <Link
              to="/explore-page"
              className={buttonVariants({
                size: "sm",
                className: "mt-auto w-full gap-1.5",
              })}
            >
              {t("resources.goToExplorer")}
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
              {t("resources.needToKnow")}
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight">{t("resources.faqHeading")}</h2>
          </div>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border bg-card">
          {FAQ_KEYS.map((key, index) => {
            const isOpen = openFaq === key;

            return (
              <div key={key} className={index !== FAQ_KEYS.length - 1 ? "border-b" : ""}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : key)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-muted/40"
                >
                  <span className="text-sm font-semibold">{t(`resources.faqs.${key}.question`)}</span>

                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`}
                  />
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 pr-12">
                    <p className="text-sm leading-6 text-muted-foreground">{t(`resources.faqs.${key}.answer`)}</p>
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
        <p>{t("resources.bottomNote")}</p>
      </div>
    </main>
  );
}
