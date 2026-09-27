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
import { useNavigate } from "react-router";
import { cn } from "cn";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { useCreatePlan } from "@/features/plans/hooks.ts";

type Category = {
  id: string;
  label: string;
  icon: typeof Flag;
  tint: string;
};

const CATEGORIES: Category[] = [
  { id: "business", label: "Business & Trade", icon: Flag, tint: "text-blue-500 bg-blue-500/10" },
  {
    id: "construction",
    label: "Construction & Real Estate",
    icon: Building2,
    tint: "text-purple-500 bg-purple-500/10",
  },
  {
    id: "licenses",
    label: "Licenses & Certificates",
    icon: FileText,
    tint: "text-success bg-success/10",
  },
  {
    id: "property",
    label: "Property & Land Records",
    icon: MapPin,
    tint: "text-orange-500 bg-orange-500/10",
  },
];

type Guide = {
  id: string;
  categoryId: string;
  location: string;
  duration: string;
  title: string;
  department: string;
  steps: number;
};

const GUIDES: Guide[] = [
  {
    id: "msme",
    categoryId: "business",
    location: "Mumbai, MH",
    duration: "3 - 5 days",
    title: "Register a Small Business (MSME / Udyam)",
    department: "Ministry of MSME",
    steps: 5,
  },
  {
    id: "fssai",
    categoryId: "licenses",
    location: "Mumbai, MH",
    duration: "7 - 10 days",
    title: "Food Safety & Standards (FSSAI) License",
    department: "FDA Maharashtra",
    steps: 6,
  },
  {
    id: "shops",
    categoryId: "licenses",
    location: "Mumbai, MH",
    duration: "1 - 2 days",
    title: "Shops & Establishment Registration",
    department: "Labor Department",
    steps: 4,
  },
  {
    id: "building-plan",
    categoryId: "construction",
    location: "Mumbai, MH",
    duration: "15 - 30 days",
    title: "Commercial Building Plan Sanction",
    department: "MCGM / BMC",
    steps: 8,
  },
  {
    id: "property-tax",
    categoryId: "property",
    location: "Mumbai, MH",
    duration: "7 - 14 days",
    title: "Property Tax Mutation Certificate",
    department: "Revenue Department",
    steps: 5,
  },
  {
    id: "trade-license",
    categoryId: "business",
    location: "Mumbai, MH",
    duration: "1 - 3 days",
    title: "Trade License Renewal",
    department: "Municipal Corporation",
    steps: 3,
  },
];

// Derived from GUIDES rather than hardcoded, so it stays correct as guides are added or removed.
const CATEGORY_COUNTS = GUIDES.reduce<Record<string, number>>((counts, guide) => {
  counts[guide.categoryId] = (counts[guide.categoryId] ?? 0) + 1;
  return counts;
}, {});

export function ExplorePage() {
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
      return g.title.toLowerCase().includes(q) || g.department.toLowerCase().includes(q);
    });
  }, [query, categoryId]);

  const startRoadmap = (guide: Guide) => {
    setStartingId(guide.id);
    setStartError(null);
    createPlan.mutate(
      { query: guide.title, title: guide.title, idempotencyKey: crypto.randomUUID() },
      {
        onSuccess: (plan) => navigate(`/plans/${plan.id}`),
        onError: (e) =>
          setStartError({ id: guide.id, message: e.message || "We couldn’t start that roadmap. Please try again." }),
        onSettled: () => setStartingId(null),
      },
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10">
      <span className="inline-flex items-center gap-1.5 rounded-full border bg-accent/60 px-3 py-1 text-xs font-medium text-accent-foreground">
        <LinkIcon className="h-3.5 w-3.5" />
        Civic Procedure Catalog
      </span>
      <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Explore Government Procedures</h1>
      <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
        Browse verified step-by-step guides for municipal, state, and central government approvals across India.
      </p>

      <div className="relative mt-6">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by procedure title, department name, or keyword..."
          aria-label="Search procedures"
          className="h-12 pl-10 text-base"
        />
      </div>

      <h2 className="mt-8 text-sm font-semibold">Browse by Category</h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {CATEGORIES.map(({ id, label, icon: Icon, tint }) => {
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
                <span className="block text-sm font-semibold">{label}</span>
                <span className="block text-xs text-muted-foreground">
                  {count} Procedure{count === 1 ? "" : "s"}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <h2 className="mt-10 text-sm font-semibold">Official Procedure Guides</h2>
      {filtered.length ? (
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((guide) => (
            <div key={guide.id} className="flex flex-col rounded-xl border bg-card p-5">
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5">
                  <MapPin className="h-3 w-3" />
                  {guide.location}
                </span>
                <span>{guide.duration}</span>
              </div>
              <h3 className="mt-3 font-semibold text-balance">{guide.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{guide.department}</p>
              <div className="mt-4 flex flex-1 items-end justify-between gap-2 border-t pt-4">
                <span className="text-sm text-muted-foreground">{guide.steps} Steps</span>
                <Button size="sm" className="gap-1" disabled={startingId === guide.id} onClick={() => startRoadmap(guide)}>
                  {startingId === guide.id && <Loader2 className="animate-spin" />}
                  Start Roadmap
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
          <p>No procedures match your search. Try a different keyword or category.</p>
        </div>
      )}
    </div>
  );
}
