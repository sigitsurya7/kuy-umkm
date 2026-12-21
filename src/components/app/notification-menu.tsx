"use client";

import { AlertTriangle, Bell, CheckCircle2, Clock, PackageMinus } from "lucide-react";
import Link from "next/link";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type NotificationItem = {
  id: string;
  title: string;
  description?: string;
  href: string;
  tone: "danger" | "warning" | "info";
  icon?: "attention" | "pending" | "stock";
};

const ICONS = { attention: AlertTriangle, pending: Clock, stock: PackageMinus };
const TONES = {
  danger: "bg-destructive-soft text-destructive",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-info",
};

/**
 * Notification centre: open work that needs the member (orders waiting,
 * orders flagged for checking, low stock). Built from live counts on each
 * page load; each entry links to the filtered list.
 */
export function NotificationMenu({ items }: { items: NotificationItem[] }) {
  const count = items.length;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={count ? `Notifikasi, ${count} perlu ditindaklanjuti` : "Notifikasi"}
        className="relative flex size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-muted aria-expanded:text-foreground md:size-9 md:hover:bg-background md:aria-expanded:bg-background"
      >
        <Bell className="size-[1.125rem]" aria-hidden />
        {count > 0 && (
          <span aria-hidden className="absolute top-2 right-2 flex size-4 items-center justify-center rounded-full bg-destructive text-[0.625rem] font-bold text-white ring-2 ring-background md:top-1 md:right-1 md:ring-canvas">
            {count}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-[min(22rem,calc(100vw-1rem))] p-0">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center justify-between border-b px-4 py-3 text-sm font-semibold text-foreground">
            Notifikasi
            {count > 0 && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{count} perlu tindakan</span>}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        {count === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-success-soft text-success">
              <CheckCircle2 className="size-5" aria-hidden />
            </span>
            <p className="text-sm font-medium">Semua beres</p>
            <p className="text-xs text-muted-foreground">Tidak ada pesanan atau stok yang perlu ditindaklanjuti.</p>
          </div>
        ) : (
          <DropdownMenuGroup className="p-1.5">
            {items.map((n) => {
              const Icon = ICONS[n.icon ?? "attention"];
              return (
                <DropdownMenuItem key={n.id} render={<Link href={n.href} />} className="items-start gap-3 rounded-lg px-2.5 py-2.5 max-md:min-h-14">
                  <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", TONES[n.tone])}>
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-foreground">{n.title}</span>
                    {n.description && <span className="mt-0.5 block text-xs text-muted-foreground">{n.description}</span>}
                  </span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
