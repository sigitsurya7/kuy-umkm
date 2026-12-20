import Link from "next/link";
import { cn } from "@/lib/utils";

/** Server-rendered pager that keeps the other query parameters. */
export function Pagination({
  page,
  pageCount,
  total,
  basePath,
  query = {},
}: {
  page: number;
  pageCount: number;
  total: number;
  basePath: string;
  query?: Record<string, string | undefined>;
}) {
  if (pageCount <= 1) return <p className="text-xs text-muted-foreground">{total} data</p>;
  const href = (p: number) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v) params.set(k, v);
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };
  const link = "inline-flex items-center rounded-md border px-3 py-1 text-sm hover:bg-muted max-md:h-11 max-md:rounded-lg max-md:px-4";
  return (
    <nav aria-label="Halaman" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <p className="text-xs text-muted-foreground">
        Halaman {page} dari {pageCount} · {total} data
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link className={link} href={href(page - 1)} rel="prev">
            Sebelumnya
          </Link>
        ) : (
          <span className={cn(link, "pointer-events-none opacity-50")}>Sebelumnya</span>
        )}
        {page < pageCount ? (
          <Link className={link} href={href(page + 1)} rel="next">
            Berikutnya
          </Link>
        ) : (
          <span className={cn(link, "pointer-events-none opacity-50")}>Berikutnya</span>
        )}
      </div>
    </nav>
  );
}
