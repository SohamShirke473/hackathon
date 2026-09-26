import { useState } from 'react';
import { ArrowRight, ClipboardList, MoreVertical, Trash2 } from 'lucide-react';
import { Link } from 'react-router';

import { Button } from '@/components/ui/button.tsx';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.tsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu.tsx';
import { Progress } from '@/components/ui/progress.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import type { PlanSummary } from '@/lib/api/types.ts';
import { NewPlanDialog } from '@/features/plans/components/NewPlanDialog.tsx';
import { useDeletePlan, usePlans } from '@/features/plans/hooks.ts';
import { timeAgo } from '@/features/plans/plan-view.ts';

export function PlansPage() {
  const plans = usePlans();
  const [toDelete, setToDelete] = useState<PlanSummary | null>(null);
  const deletePlan = useDeletePlan();

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">My plans</h1>
          <p className="mt-1 text-base text-muted-foreground">Each plan is a step-by-step guide for one task.</p>
        </div>
        <NewPlanDialog />
      </header>

      <div className="mt-8">
        {plans.isPending ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-40 rounded-xl" />
            ))}
          </div>
        ) : plans.isError ? (
          <div role="alert" className="rounded-xl border bg-card p-6">
            <h2 className="text-lg font-semibold">We couldn’t load your plans.</h2>
            <p className="mt-1 text-muted-foreground">Check your connection and try again.</p>
            <Button variant="outline" className="mt-4 h-11" onClick={() => plans.refetch()}>
              Try again
            </Button>
          </div>
        ) : plans.data.data.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border border-dashed bg-card px-6 py-14 text-center">
            <ClipboardList className="size-10 text-muted-foreground" aria-hidden="true" />
            <h2 className="mt-4 text-xl font-semibold">No saved plans</h2>
            <p className="mt-1 max-w-sm text-muted-foreground">Your saved plans will appear here.</p>
            <div className="mt-6">
              <NewPlanDialog triggerLabel="Create your first plan" />
            </div>
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {plans.data.data.map((plan) => (
              <PlanCard key={plan.id} plan={plan} onDelete={() => setToDelete(plan)} />
            ))}
          </ul>
        )}
      </div>

      <Dialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete “{toDelete?.title}”?</DialogTitle>
            <DialogDescription>Your answers and progress for this plan will be removed. This can’t be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" className="h-11" />}>Keep plan</DialogClose>
            <Button
              variant="destructive"
              className="h-11"
              disabled={deletePlan.isPending}
              onClick={() => toDelete && deletePlan.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })}
            >
              Delete plan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PlanCard({ plan, onDelete }: { plan: PlanSummary; onDelete: () => void }) {
  const progress = plan.progress;
  return (
    <li className="relative flex flex-col rounded-xl border bg-card p-5 transition-shadow focus-within:ring-3 focus-within:ring-ring/40 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">
            {plan.state === 'draft' ? (plan.activeRunId ? 'Researching…' : 'Not ready yet') : (plan.procedureTitle ?? 'Ready')}
          </p>
          <h2 className="mt-0.5 text-lg font-semibold leading-snug">
            <Link to={`/plans/${plan.id}`} className="outline-none after:absolute after:inset-0 after:rounded-xl">
              {plan.title}
            </Link>
          </h2>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon" className="relative z-10 size-11 shrink-0" aria-label={`More actions for ${plan.title}`} />}
          >
            <MoreVertical />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash2 /> Delete plan
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="mt-5">
        {progress && progress.total > 0 ? (
          <>
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-medium">
                {progress.completed} of {progress.total} steps done
              </span>
              <span className="text-muted-foreground tabular-nums">{progress.percent ?? 0}%</span>
            </div>
            <Progress value={progress.percent ?? 0} aria-label={`${plan.title} progress`} className="mt-2 [&_[data-slot=progress-track]]:h-2" />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {plan.state === 'draft'
              ? plan.activeRunId
                ? 'We’re looking up official sources for this plan.'
                : 'Open to answer questions or continue research.'
              : 'Open to see your steps.'}
          </p>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
        <span>Updated {timeAgo(plan.updatedAt)}</span>
        <span className="inline-flex items-center gap-1 font-medium text-primary">
          Open <ArrowRight className="size-4" aria-hidden="true" />
        </span>
      </div>
    </li>
  );
}
