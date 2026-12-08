import { Skeleton } from "@/components/ui/skeleton";

export function PokemonSkeleton() {
  return (
    <div className="flex min-h-[168px] flex-col items-center justify-center rounded-xl border border-border/70 bg-card p-3">
      <Skeleton className="h-20 w-20 rounded-lg" />
      <Skeleton className="mt-2 h-3 w-16" />
      <div className="mt-1.5 flex gap-1">
        <Skeleton className="h-3 w-8" />
        <Skeleton className="h-3 w-8" />
      </div>
    </div>
  );
}
