import { Inbox, Lock, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Page title block used by every workspace page: title, one-line purpose,
 * and the page's primary actions (on phones the actions span the width).
 */
export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[1.375rem] leading-tight font-bold tracking-tight md:text-2xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-prose text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">{actions}</div>}
    </header>
  );
}

/** Shown when the member lacks the permission for a page (services enforce it too). */
export function NoAccess({ title }: { title: string }) {
  return (
    <div className="space-y-6">
      <h1 className="text-[1.375rem] leading-tight font-bold tracking-tight md:text-2xl">{title}</h1>
      <EmptyState title="Anda tidak memiliki akses ke halaman ini" icon={Lock}>
        Hubungi pemilik bisnis bila Anda memerlukannya.
      </EmptyState>
    </div>
  );
}

/** Nothing to list yet (or no match): a calm illustration, a sentence, and optionally the next step. */
export function EmptyState({ title, children, icon: Icon = Inbox, action }: { title: string; children?: ReactNode; icon?: LucideIcon; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed bg-muted/30 px-6 py-12 text-center">
      <span className="mb-3 flex size-11 items-center justify-center rounded-xl bg-background text-muted-foreground shadow-xs ring-1 ring-border">
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="text-sm font-semibold">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-muted-foreground">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
