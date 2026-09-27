import { useMemo, useState } from "react";
import {
  ArrowRight,
  Building2,
  FileText,
  Flag,
  Landmark,
  Link as LinkIcon,
  Loader2,
  MapPin,
  Search,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { cn } from "cn";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { useCreatePlan } from "@/features/plans/hooks.ts";

type Category = {
  id: string;
  labelKey: "business" | "construction" | "licenses" | "property";
  icon: typeof Flag;
  tint: string;
};

const CATEGORIES: Category[] = [
  { id: "business", labelKey: "business", icon: Flag, tint: "text-blue-500 bg-blue-500/10" },
  { id: "construction", labelKey: "construction", icon: Building2, tint: "text-purple-500 bg-purple-500/10" },
  { id: "licenses", labelKey: "licenses", icon: FileText, tint: "text-success bg-success/10" },
  { id: "property", labelKey: "property", icon: MapPin, tint: "text-orange-500 bg-orange-500/10" },
];

type Guide = {
  id: string;
  categoryId: string;
  guideKey: "msme" | "fssai" | "shops" | "buildingPlan" | "propertyTax" | "tradeLicense";
  steps: number;
};

const GUIDES: Guide[] = [
  { id: "msme", categoryId: "business", guideKey: "msme", steps: 5 },
  { id: "fssai", categoryId: "licenses", guideKey: "fssai", steps: 6 },
  { id: "shops", categoryId: "licenses", guideKey: "shops", steps: 4 },
  { id: "building-plan", categoryId: "construction", guideKey: "buildingPlan", steps: 8 },
  { id: "property-tax", categoryId: "property", guideKey: "propertyTax", steps: 5 },
  { id: "trade-license", categoryId: "business", guideKey: "tradeLicense", steps: 3 },
];

// Derived from GUIDES rather than hardcoded, so it stays correct as guides are added or removed.
const CATEGORY_COUNTS = GUIDES.reduce<Record<string, number>>((counts, guide) => {
  counts[guide.categoryId] = (counts[guide.categoryId] ?? 0) + 1;
  return counts;
}, {});

export function ExplorePage() {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [startError, setStartError] = useState<{ id: string; message: string } | null>(null);
  const createPlan = useCreatePlan();
  const navigate = useNavigate();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GUIDES.filter((g) => {
      if (categoryId && g.categoryId !== categoryId) return false;
      if (!q) return true;
      const title = t(`explore.guides.${g.guideKey}.title`).toLowerCase();
      const department = t(`explore.guides.${g.guideKey}.department`).toLowerCase();
      return title.includes(q) || department.includes(q);
    });
  }, [query, categoryId, t]);

  const startRoadmap = (guide: Guide) => {
    const title = t(`explore.guides.${guide.guideKey}.title`);
    setStartingId(guide.id);
    setStartError(null);
    createPlan.mutate(
      { query: title, title, idempotencyKey: crypto.randomUUID() },
      {
        onSuccess: (plan) => navigate(`/plans/${plan.id}`),
        onError: (e) => setStartError({ id: guide.id, message: e.message || t("explore.errorGeneric") }),
        onSettled: () => setStartingId(null),
      },
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10">
      <span className="inline-flex items-center gap-1.5 rounded-full border bg-accent/60 px-3 py-1 text-xs font-medium text-accent-foreground">
        <LinkIcon className="h-3.5 w-3.5" />
        {t("explore.badge")}
      </span>
      <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">{t("explore.title")}</h1>
      <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">{t("explore.subtitle")}</p>

      <div className="relative mt-6">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("explore.searchPlaceholder")}
          aria-label={t("explore.searchAriaLabel")}
          className="h-12 pl-10 text-base"
        />
      </div>

      <h2 className="mt-8 text-sm font-semibold">{t("explore.browseByCategory")}</h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {CATEGORIES.map(({ id, labelKey, icon: Icon, tint }) => {
          const active = categoryId === id;
          const count = CATEGORY_COUNTS[id] ?? 0;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setCategoryId(active ? null : id)}
              aria-pressed={active}
              className={cn(
                "flex items-center gap-3 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-muted/50",
                active && "border-ring bg-muted/50 ring-1 ring-ring/50",
              )}
            >
              <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", tint)}>
                <Icon className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-semibold">{t(`explore.categories.${labelKey}`)}</span>
                <span className="block text-xs text-muted-foreground">
                  {t("explore.procedureCount", { count })}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <h2 className="mt-10 text-sm font-semibold">{t("explore.procedureGuides")}</h2>
      {filtered.length ? (
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((guide) => (
            <div key={guide.id} className="flex flex-col rounded-xl border bg-card p-5">
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5">
                  <MapPin className="h-3 w-3" />
                  {t("nav.location")}
                </span>
                <span>{t(`explore.guides.${guide.guideKey}.duration`)}</span>
              </div>
              <h3 className="mt-3 font-semibold text-balance">{t(`explore.guides.${guide.guideKey}.title`)}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t(`explore.guides.${guide.guideKey}.department`)}</p>
              <div className="mt-4 flex flex-1 items-end justify-between gap-2 border-t pt-4">
                <span className="text-sm text-muted-foreground">{t("explore.stepsCount", { count: guide.steps })}</span>
                <Button size="sm" className="gap-1" disabled={startingId === guide.id} onClick={() => startRoadmap(guide)}>
                  {startingId === guide.id && <Loader2 className="animate-spin" />}
                  {t("explore.startRoadmap")}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
              {startError?.id === guide.id && (
                <p role="alert" className="mt-2 text-xs font-medium text-destructive">
                  {startError.message}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-3 flex flex-col items-center gap-2 rounded-xl border bg-card p-10 text-center text-muted-foreground">
          <Landmark className="h-8 w-8 opacity-50" />
          <p>{t("explore.noResults")}</p>
        </div>
      )}
    </div>
  );
}
