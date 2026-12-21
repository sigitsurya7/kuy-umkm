# KUY! UMKM design system

The dashboard (`/t/*`), platform admin (`/admin/*`), account pages (`/dashboard/*`) and sign-in pages share one visual language. Storefronts (`/site/*`) have their own theme (tenant palettes, `--store-*` variables) and do not use these tokens.

Everything here is implemented with Tailwind v4 utilities over CSS variables in `src/app/globals.css`, and with the components in `src/components/ui` (shadcn on Base UI) and `src/components/app`. No component library or font beyond these is added.

## Principles

1. **Work first.** Each screen leads with what needs action (to-do tiles, notifications), then figures, then history.
2. **One component per job.** A status is always a `Badge` variant, a callout is always `Notice`, a list page is always `PageHeader` → `SearchForm` → `TableFrame`/`Table` → `Pagination`.
3. **Colour means something.** Jade is the brand and the primary action. Status colours are used only for status, always with a word or icon next to them.
4. **Comfortable density.** 36px controls and 40px table rows on desktop; 44px or more touch targets on phones.
5. **Quiet motion.** 100–200ms fades and slides for popups, sheets and the sidebar; everything stops when the user asks for reduced motion.

## Colour

All neutrals carry a faint jade tint (hue 165), so greys sit with the brand.

| Token | Use |
|---|---|
| `primary` (jade, `oklch(0.47 0.1 163)`) | primary buttons, active navigation, links, focus ring (`ring`), charts (`chart-1`) |
| `secondary` | soft jade surfaces: avatars, hovered quick actions, "secondary" buttons |
| `brand` / `brand-ink` (marigold) | the "!" of the wordmark and the spark of the mark; the `brand` badge ("Admin"). Never for status |
| `canvas` | application background behind the header, sidebar and the workspace panel |
| `background` / `card` / `popover` | white surfaces: the workspace panel, cards, menus, dialogs |
| `foreground` / `muted-foreground` | primary / secondary text (muted is ≥ 4.5:1 on white) |
| `border` / `input` | dividers and card edges / form control borders |
| `success` + `success-soft` | done, paid, healthy (`Selesai`, domain active, "Semua beres") |
| `warning` + `warning-soft` | waiting for someone (`Menunggu`, partly received, low stock, development mode) |
| `info` + `info-soft` | in progress (`Dikonfirmasi`, `Dikirim`, `Dipesan`) |
| `destructive` + `destructive-soft` | errors, out of stock, needs checking, delete actions |

Soft variants are backgrounds; the strong colour is the text or icon on them.

Chart colours: `chart-1` (jade) is the single-series colour (validated with the dataviz palette checker: lightness band, chroma, ≥ 3:1 on white). `chart-2…5` are reserved for future multi-series charts and must be validated before use.

## Typography

**Plus Jakarta Sans** (`--font-app`, typeface designed in Jakarta), loaded with `next/font`. Geist Mono is used for codes (order numbers, DNS records). Storefronts keep Geist (`--font-geist`).

| Role | Class |
|---|---|
| Page title (h1) | `text-[1.375rem] md:text-2xl font-bold tracking-tight leading-tight` (via `PageHeader`) |
| Section heading | `text-base font-semibold tracking-tight` |
| Card title | `CardTitle` (`text-base font-semibold`) |
| Body | `text-sm` (16px in form fields on phones, so iOS does not zoom) |
| Description / helper | `text-sm text-muted-foreground` |
| Label / table head | `text-xs font-semibold uppercase tracking-wide text-muted-foreground` |
| Numbers | `tabular-nums`; KPI values `text-xl`–`text-2xl font-bold` |

## Shape, spacing, depth

- Radius base `--radius: 0.625rem`. Controls `rounded-lg`, cards and tables `rounded-xl`, the workspace panel and dialogs `rounded-2xl`, badges and pills `rounded-full`.
- Spacing on a 4px grid. Page sections `space-y-6`; card padding 16px (phones) / 20px; workspace padding 16px / 32px.
- Depth: `shadow-xs` for cards, inputs and outline buttons; `shadow-lg` for menus and popovers; `shadow-xl` for dialogs. Borders are 1px `border`.

## Application shell

`AppShell` (`src/components/app/shell.tsx`) frames every signed-in area:

```
┌──────────────────── header (full width) ─────────────────────┐
│ brand      │ breadcrumbs        search · notifications · user │
├────────────┼──────────────────────────────────────────────────┤
│ sidebar    │ ╭──────── workspace panel (white) ─────────────╮ │
│ business   │ │ PageHeader                                   │ │
│ nav groups │ │ content                                      │ │
│ collapse   │ ╰──────────────────────────────────────────────╯ │
│            │ footer: © year · version · environment           │
```

| Width | Behaviour |
|---|---|
| ≥ 1024px (lg) | full sidebar (15.5rem); the member can collapse it to an icon rail; the choice is kept in the `kuy_sidebar` cookie so the server renders it right |
| 768–1023px (md) | icon rail (4.5rem) with tooltips |
| < 768px | compact app bar (page title + business, search, notifications, account), bottom navigation with the 4 main sections + **Menu** sheet; no sidebar |

Parts:

- **Header** (`AppHeader`): brand area as wide as the sidebar; breadcrumbs from the navigation model (`crumbsFor`: area › section › sub-page › Detail/Baru); search; notifications (tenant area only); account menu (name on wide screens). Includes a "Lewati ke konten" skip link.
- **Sidebar** (`SideNav`, `SidebarCard`, `SidebarToggle` in `side-nav.tsx`): area identity card, grouped items with uppercase group labels, active item as a white pill with a jade marker, expandable sub-menus (Stok, Pembelian), collapse control.
- **Search** (`CommandSearch`, Ctrl/⌘ K): pages and sub-pages, quick actions and "Cari “…” di Pesanan/Produk/…" — all passed in by the layout after the permission checks; on phones it opens as a bottom sheet.
- **Notifications** (`NotificationMenu`): live counts from `getAttentionSummary` (orders flagged for checking, orders waiting for confirmation, low stock), each gated by the permission of the page it links to.
- **Footer** (`AppFooter`): product, year, version from `package.json`, "Mode pengembangan" outside production.
- **Phone navigation** (`MobileNav`): bottom bar and grouped Menu sheet.

The navigation model is one `NavItem[]` per area, built on the server from the member's permissions and used by the sidebar, phone menu, breadcrumbs and search alike.

## Components

| Component | Notes |
|---|---|
| `Button` | `default` (jade), `outline`, `secondary`, `ghost`, `destructive`, `link`; sizes `xs` 28 · `sm` 32 · `default` 36 · `lg` 40px, all ≥ 40–48px on phones; `icon*` sizes likewise |
| `Input`, `NativeSelect`, `Select`, `Textarea` | white, 1px `input` border, `shadow-xs`, darker border on hover, 3px jade focus ring, red border + ring when `aria-invalid`; 44px on phones |
| `Badge` | `default`, `secondary`, `outline`, `destructive`, `success`, `warning`, `info`, `brand`. Status maps: orders (`orders/status-badge.tsx`), purchase orders (`purchasing/po-status-badge.tsx`), domains, SEO checks, stock counts, products |
| `Card` | white, `rounded-xl`, `ring-1 ring-border`, `shadow-xs`, header/title/description/action/content/footer slots |
| `TableFrame` + `Table` | rounded, bordered frame; muted header row with small uppercase labels; 40px+ rows with hover; `cards` mode turns rows into cards on phones (`label`, `card` placement on cells, `tableRowLinkClass` to make the whole card tappable) |
| `PageHeader` | title, one-line description, actions (full width on phones) |
| `EmptyState` | icon tile, title, sentence, optional action; `NoAccess` uses it |
| `Notice` | callout with tone `info`/`warning`/`success`/`danger` and an icon |
| `SubNav` | tabs between pages of one section (sticky under the app bar on phones) |
| `StickyActions` | form actions kept reachable on phones above the bottom navigation |
| `DropdownMenu`, `Select` popups | `rounded-xl`, `shadow-lg`, 44px items on phones, keyboard navigation from Base UI |
| `Dialog`, `AlertDialog` | centred `rounded-2xl` dialog from 640px; bottom sheet with grab handle, safe-area padding and sticky footer below |
| `Tooltip` | dark, small; used for the icon rail |
| `Skeleton`, `ShellSkeleton` | loading placeholders with the same geometry as the real content |
| Toasts | `sonner`, top centre |

Not built because no page needs them yet: switch, radio group, popover, tabs widget, drawer (the sheet-style `Dialog` covers phones). Add them from Base UI with the same tokens when a feature needs them.

## Data pages

List pages follow one pattern: `PageHeader` → `SearchForm` (search + filters + submit in one row; wraps on phones) → `TableFrame`/`Table` (cards on phones) → `Pagination`. Status in a column is a `Badge`; row actions sit in the last column (icon buttons with `aria-label`) or in the card's actions row on phones. Sorting and bulk actions are not offered because the list APIs do not support them; adding them is an API change, not a styling one.

## Dashboard

`/t/[tenantSlug]`: greeting and website status → quick actions (permission-gated) → to-do tiles → KPI cards with a trend chip (arrow + percentage + screen-reader word) → daily paid sales chart (14 days; 7 on phones; hover/focus tooltip; table view) and best sellers → recent orders and low stock → activity timeline and business profile completeness. All figures are real queries (`reports/dashboard.service.ts`); nothing is estimated.

## Accessibility

- Contrast: text tokens ≥ 4.5:1 on their surfaces; chart colour ≥ 3:1.
- Focus: every interactive element shows a 3px ring (`focus-visible:ring-3 ring-ring/50`).
- Keyboard: skip link; Ctrl/⌘ K search with arrow keys and Enter; menus and dialogs from Base UI (focus trap, Escape, outside click); sub-menu toggles are buttons with `aria-expanded`.
- Semantics: one `h1` per page; `aria-current="page"` on active navigation; breadcrumbs in `nav[aria-label=Breadcrumb]`; status never by colour alone.
- Touch: ≥ 44px targets on phones; safe-area insets for notch and home indicator.
- Motion: `prefers-reduced-motion` disables transitions and animations globally.
