import { Skeleton } from "@/components/ui/skeleton";
import { BrandMark } from "./brand";

/** Placeholder frame while the member and their permissions load. Same geometry as AppShell. */
export function ShellSkeleton({ sidebar }: { sidebar?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background md:bg-canvas" aria-busy="true">
      <div className="flex h-[calc(3.5rem+var(--safe-top))] items-center gap-3 border-b px-4 pt-(--safe-top) md:h-15 md:border-b-0 md:pt-0 md:pl-[1.1rem]">
        <BrandMark className="size-8 opacity-60" />
        <Skeleton className="h-4 w-40 md:ml-4" />
        <Skeleton className="ml-auto size-8 rounded-full" />
      </div>
      <div className="flex flex-1">
        {sidebar && (
          <div className="hidden w-[4.5rem] shrink-0 flex-col gap-2 p-3 md:flex lg:w-[15.5rem]">
            <Skeleton className="h-14 w-full rounded-xl" />
            {Array.from({ length: 7 }, (_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        )}
        <div className={sidebar ? "flex-1 md:pr-3" : "flex-1 md:px-3"}>
          <div className="h-full space-y-4 bg-background p-5 md:rounded-2xl md:p-8 md:ring-1 md:ring-border">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-72 max-w-full" />
            <Skeleton className="h-40 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}
