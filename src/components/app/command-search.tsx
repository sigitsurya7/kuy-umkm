"use client";

import { ArrowRight, CornerDownLeft, Plus, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { NAV_ICONS, type NavItem } from "./side-nav";

/** A shortcut to a page the member may open (e.g. "Tambah produk"). */
export type SearchAction = { label: string; href: string; keywords?: string };

type Entry = { id: string; label: string; hint?: string; href: string; kind: "page" | "action" | "find"; icon?: NavItem["icon"] };

const norm = (s: string) => s.toLocaleLowerCase("id").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Global search (Ctrl/⌘ K): jump to any page of the navigation, run a quick
 * action, or search a list (orders, products…) with the text typed. It only
 * offers what the layout passed in, which the server already filtered by the
 * member's permissions; the list pages do the actual searching.
 */
export function CommandSearch({ items, actions = [], targets = [] }: { items: NavItem[]; actions?: SearchAction[]; targets?: { label: string; href: string }[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const router = useRouter();
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pages = useMemo<Entry[]>(
    () =>
      items.flatMap((i) => [
        { id: i.href, label: i.label, hint: i.group, href: i.href, kind: "page" as const, icon: i.icon },
        ...(i.children ?? []).filter((c) => c.href !== i.href).map((c) => ({ id: c.href, label: c.label, hint: i.label, href: c.href, kind: "page" as const, icon: i.icon })),
      ]),
    [items],
  );

  const q = norm(query.trim());
  const entries: Entry[] = [
    ...(q ? targets.map((t) => ({ id: `find:${t.href}`, label: `Cari “${query.trim()}” di ${t.label}`, href: `${t.href}?q=${encodeURIComponent(query.trim())}`, kind: "find" as const })) : []),
    ...pages.filter((p) => !q || norm(`${p.label} ${p.hint ?? ""}`).includes(q)),
    ...actions.filter((a) => !q || norm(`${a.label} ${a.keywords ?? ""}`).includes(q)).map((a) => ({ id: `act:${a.href}`, label: a.label, href: a.href, kind: "action" as const })),
  ];
  const active = Math.min(index, Math.max(entries.length - 1, 0));

  function go(e: Entry | undefined) {
    if (!e) return;
    setOpen(false);
    router.push(e.href);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (active + (e.key === "ArrowDown" ? 1 : -1) + entries.length) % Math.max(entries.length, 1);
      setIndex(next);
      listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(entries[active]);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Cari menu atau data"
        aria-keyshortcuts="Control+K Meta+K"
        className={cn(
          "flex items-center gap-2 rounded-lg text-sm text-muted-foreground transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          "size-11 justify-center hover:bg-muted hover:text-foreground",
          "md:h-9 md:w-9 lg:w-64 lg:justify-start lg:bg-background lg:px-3 lg:ring-1 lg:ring-border lg:hover:bg-background lg:hover:ring-input",
        )}
      >
        <Search className="size-[1.125rem] shrink-0 lg:size-4" aria-hidden />
        <span className="hidden flex-1 text-left lg:inline">Cari menu atau data…</span>
        <kbd className="hidden rounded border bg-muted px-1.5 font-sans text-[0.6875rem] font-medium text-muted-foreground lg:inline">Ctrl K</kbd>
      </button>

      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (o) {
            setQuery("");
            setIndex(0);
          }
        }}
      >
        <DialogContent showCloseButton={false} className="gap-0 overflow-hidden p-0 sm:top-[18%] sm:max-w-lg sm:translate-y-0 sm:p-0 max-sm:pt-5 max-sm:pb-(--sheet-pad)">
          <DialogTitle className="sr-only">Pencarian</DialogTitle>
          <DialogDescription className="sr-only">Ketik nama halaman, tindakan, atau kata yang ingin dicari. Gunakan panah atas dan bawah lalu Enter.</DialogDescription>
          <div className="flex items-center gap-3 border-b px-4">
            <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setIndex(0);
              }}
              onKeyDown={onKeyDown}
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={entries[active] ? `${listId}-${active}` : undefined}
              aria-autocomplete="list"
              placeholder="Cari halaman, tindakan, atau data…"
              enterKeyHint="go"
              className="h-13 min-w-0 flex-1 bg-transparent text-[0.9375rem] outline-none placeholder:text-muted-foreground max-md:h-14"
            />
            <kbd className="hidden rounded border bg-muted px-1.5 font-sans text-[0.6875rem] text-muted-foreground sm:inline">Esc</kbd>
          </div>
          <ul ref={listRef} id={listId} role="listbox" aria-label="Hasil" className="max-h-[min(24rem,60dvh)] overflow-y-auto overscroll-contain p-2">
            {entries.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted-foreground">Tidak ada hasil untuk “{query}”.</li>}
            {entries.map((e, i) => {
              const Icon = e.kind === "action" ? Plus : e.kind === "find" ? Search : e.icon ? NAV_ICONS[e.icon] : ArrowRight;
              const first = i === 0 || entries[i - 1].kind !== e.kind;
              return (
                <li key={e.id} role="presentation">
                  {first && (
                    <p role="presentation" className="px-3 pt-2 pb-1 text-[0.6875rem] font-semibold tracking-wider text-muted-foreground uppercase">
                      {e.kind === "find" ? "Cari data" : e.kind === "action" ? "Tindakan cepat" : "Halaman"}
                    </p>
                  )}
                  <div
                    id={`${listId}-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={i === active}
                    onMouseMove={() => setIndex(i)}
                    onClick={() => go(e)}
                    className={cn(
                      "flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm max-md:min-h-12",
                      i === active && "bg-secondary text-secondary-foreground",
                    )}
                  >
                    <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground", i === active && "bg-background text-primary")}>
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium">{e.label}</span>
                    {e.hint && <span className="hidden truncate text-xs text-muted-foreground sm:inline">{e.hint}</span>}
                    {i === active && <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground max-md:hidden" aria-hidden />}
                  </div>
                </li>
              );
            })}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
