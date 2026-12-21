"use client"

import * as React from "react"
import { cn } from "cn"

/*
 * Tables have two presentations below md (768px):
 *
 * - default: the table scrolls horizontally inside its container — for
 *   genuinely tabular data (spreadsheet-like stock counts).
 * - `cards`: every row becomes a card. One markup, one data source: the same
 *   <tr>/<td> are laid out as a card with CSS, so desktop and mobile never
 *   diverge. Cells say how they appear in the card through `card`:
 *     "title"   first line, left (the record's name / number)
 *     "aside"   first line, right (amount, status)
 *     "full"    full-width line without a label (secondary text)
 *     "actions" bottom row, right-aligned, above the row link
 *     "hidden"  not shown in the card (redundant on a card)
 *   and any other cell with a `label` shows as "label ……… value".
 *   Columns hidden on small desktops (`hidden sm:table-cell`) are shown in
 *   the card, so no field is lost on phones.
 *
 * All card styles are `in-data-[cards]:max-md:` variants, so they only apply
 * inside a cards table below md and win over the cells' own utilities
 * without !important.
 */

function Table({ className, cards = false, ...props }: React.ComponentProps<"table"> & { cards?: boolean }) {
  return (
    <div
      data-slot="table-container"
      data-cards={cards ? "" : undefined}
      className="relative w-full overflow-x-auto in-data-[cards]:max-md:overflow-visible data-[cards]:max-md:overflow-visible"
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-sm in-data-[cards]:max-md:block", className)}
        {...props}
      />
    </div>
  )
}

/**
 * Wrapper used around list tables: a bordered box on desktop, nothing on
 * phones (the cards carry their own borders).
 */
function TableFrame({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="table-frame" className={cn("md:overflow-hidden md:rounded-xl md:border md:shadow-xs", className)} {...props} />
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("bg-muted/50 [&_tr]:border-b [&_tr]:hover:bg-transparent in-data-[cards]:max-md:hidden", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn(
        "[&_tr:last-child]:border-0 in-data-[cards]:max-md:flex in-data-[cards]:max-md:flex-col in-data-[cards]:max-md:gap-3",
        className
      )}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        // Phones: one summary box; its rows stay "label … amount" lines, not cards.
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0 in-data-[cards]:max-md:mt-3 in-data-[cards]:max-md:block in-data-[cards]:max-md:overflow-hidden in-data-[cards]:max-md:rounded-xl in-data-[cards]:max-md:border in-data-[cards]:max-md:[&>tr]:rounded-none in-data-[cards]:max-md:[&>tr]:border-b in-data-[cards]:max-md:[&>tr]:bg-transparent in-data-[cards]:max-md:[&>tr]:px-4 in-data-[cards]:max-md:[&>tr]:py-3 in-data-[cards]:max-md:[&>tr]:shadow-none in-data-[cards]:max-md:[&>tr]:ring-0 in-data-[cards]:max-md:[&>tr>td]:col-span-1 in-data-[cards]:max-md:[&>tr>td:last-child]:text-right",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted",
        "in-data-[cards]:max-md:relative in-data-[cards]:max-md:grid in-data-[cards]:max-md:grid-cols-[minmax(0,1fr)_auto] in-data-[cards]:max-md:items-start in-data-[cards]:max-md:gap-x-3 in-data-[cards]:max-md:gap-y-2 in-data-[cards]:max-md:rounded-xl in-data-[cards]:max-md:border-0 in-data-[cards]:max-md:bg-card in-data-[cards]:max-md:p-4 in-data-[cards]:max-md:ring-1 in-data-[cards]:max-md:ring-border in-data-[cards]:max-md:shadow-xs in-data-[cards]:max-md:hover:bg-card in-data-[cards]:max-md:active:bg-muted/40",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10 px-3 text-left align-middle text-xs font-semibold tracking-wide whitespace-nowrap text-muted-foreground uppercase [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

type CardPlacement = "title" | "aside" | "full" | "actions" | "hidden"

const CARD_PLACEMENT: Record<CardPlacement, string> = {
  title: "in-data-[cards]:max-md:col-start-1 in-data-[cards]:max-md:row-start-1 in-data-[cards]:max-md:block in-data-[cards]:max-md:text-left in-data-[cards]:max-md:text-[0.9375rem]",
  aside: "in-data-[cards]:max-md:col-start-2 in-data-[cards]:max-md:row-start-1 in-data-[cards]:max-md:block in-data-[cards]:max-md:justify-self-end in-data-[cards]:max-md:text-right",
  full: "in-data-[cards]:max-md:block in-data-[cards]:max-md:text-left",
  actions:
    "in-data-[cards]:max-md:relative in-data-[cards]:max-md:z-10 in-data-[cards]:max-md:mt-1 in-data-[cards]:max-md:flex-wrap in-data-[cards]:max-md:justify-end in-data-[cards]:max-md:border-t in-data-[cards]:max-md:pt-3",
  hidden: "in-data-[cards]:max-md:hidden",
}

function TableCell({
  className,
  label,
  card,
  children,
  ...props
}: React.ComponentProps<"td"> & {
  /** Shown before the value when the row is a card (phones). */
  label?: string
  /** Where the cell goes when the row is a card. */
  card?: CardPlacement
}) {
  return (
    <td
      data-slot="table-cell"
      data-label={label}
      className={cn(
        "px-3 py-2.5 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0",
        "in-data-[cards]:max-md:col-span-full in-data-[cards]:max-md:flex in-data-[cards]:max-md:min-w-0 in-data-[cards]:max-md:items-baseline in-data-[cards]:max-md:justify-between in-data-[cards]:max-md:gap-4 in-data-[cards]:max-md:p-0 in-data-[cards]:max-md:whitespace-normal",
        "in-data-[cards]:max-md:data-[label]:before:shrink-0 in-data-[cards]:max-md:data-[label]:before:text-muted-foreground in-data-[cards]:max-md:data-[label]:before:content-[attr(data-label)]",
        card && CARD_PLACEMENT[card],
        className
      )}
      {...props}
    >
      {label && !card ? (
        <div data-slot="table-cell-value" className="contents in-data-[cards]:max-md:block in-data-[cards]:max-md:min-w-0 in-data-[cards]:max-md:text-right">
          {children}
        </div>
      ) : (
        children
      )}
    </td>
  )
}

/**
 * Add to the record's main link inside a cards table: on phones the whole
 * card becomes the tap target (cells with `card="actions"` stay on top).
 */
const tableRowLinkClass =
  "in-data-[cards]:max-md:after:absolute in-data-[cards]:max-md:after:inset-0 in-data-[cards]:max-md:after:rounded-xl in-data-[cards]:max-md:after:content-['']"

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableFrame,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
  tableRowLinkClass,
}
