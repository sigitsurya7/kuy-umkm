# Website engine & storefront

**Status: implemented (Phase 5).** Code: `src/server/modules/website/`,
`src/server/modules/storefront/`, `src/app/site/`, `src/components/storefront/`,
dashboard `src/app/t/[tenantSlug]/website`.

## Model

```
template release (code)        websites (1 per tenant)              website_revisions (append-only)
key@version, sections,   ◄──── template_key, template_version  ──►  number 1,2,3…, template_key/version,
default theme, frozen          draft (JSON), draft_updated_at        content (JSON), published_by, created_at
                               published_revision_id ─────────────►  (the live one)
                               published_page_slugs, llms_txt_enabled
```

* **Template releases are code**, not database rows: `templates.ts` lists
  `sederhana@1.0.0`, `sederhana@1.1.0` (adds *Gambar & teks*) and
  `hangat@1.0.0`. A release is frozen at runtime and its contract (allowed
  sections, default theme) is pinned by a test; changing a shipped release
  fails `tests/website.test.ts`. A change ships as a new version.
  *Deviation from the Phase 2 design* (which had `templates` /
  `template_versions` tables): releases contain renderer code, so a table
  could only ever mirror the code; keeping them in code removes a sync
  problem. Revisions still store `template_key` + `template_version`
  (semver CHECK) and a published revision always renders with its own release.
* **Content** is a JSON document: `{ theme: { palette, font }, pages[] }`.
  The first page is the home page; other pages have a slug (not a reserved
  storefront path such as `produk`, `kategori`, `kontak`, `sitemap`, …).
  Pages contain **registered sections** (hero, text, products, categories,
  FAQ, contact, image + text), each validated by its own Zod schema; the
  release decides which section types are allowed. Tenants never supply
  HTML, CSS, JavaScript or URLs — buttons point at derived targets
  (product list, contact page, `wa.me` with the profile's number).
* **Draft vs published.** The dashboard edits the draft on `websites`.
  Publishing locks the row, re-validates the draft (including that media and
  categories still belong to the tenant), inserts revision `max+1`, and
  points `published_revision_id` at it. Revisions are append-only (trigger).
  Restoring copies an old revision into the draft; nothing goes live until
  the next publish.
* **Upgrades are explicit.** When a newer release of the same template
  exists the dashboard offers it; content is migrated only if every used
  section exists in the target (`migrateContent`), otherwise the owner is
  told which sections to remove first.
* Starter content uses only the business name and tagline — no invented text.

## Request flow

```
GET https://kopi-senja.<root>/produk/es-kopi
  proxy.ts → routeStorefrontRequest()        (system role, one domain query)
    host not ACTIVE / tenant not ACTIVE       → 404 (plain)
    non-primary host                          → 301 https://<primary>/produk/es-kopi
    unpublished site, path ≠ /                → 404 page (tenant-branded)
    product/category/page exists              → rewrite /site/<tenantId>/produk/es-kopi
    url_redirects has the path                → 301 to the new path
    otherwise                                 → rewrite to not-found page with status 404
  /site/[tenantId]/… renders from cached loaders
```

With Cache Components a page streams with status 200 before it could call
`notFound()`, so **every status is decided in the proxy**. Trailing slashes
are 308-redirected by Next.js itself before the proxy runs. The not-found
rewrite also sets `x-storefront-not-found: 1` (stripped from client requests)
so the layout emits `noindex` and a 404 title; Next.js adds its own
`noindex` for 404 responses as well.

The proxy reads the database on every storefront request (indexed lookups:
domain by hostname, product/category by `(tenant_id, slug)`, redirect by
`(tenant_id, from_path)`).

## Caching

`src/app/site/cached.ts` wraps the plain loaders of
`storefront.service.ts` with `'use cache'`. Every entry is keyed by its
arguments (always including the tenant id) and tagged `site:<tenantId>` and `site:*` (invalidated when a platform admin
edits plan entitlements, which affect every tenant);
`cacheLife("minutes")` bounds staleness. `handle()` in
`src/server/http/api.ts` calls `revalidateTag("site:<id>", { expire: 0 })`
after any successful non-GET request under `/api/v1/tenants/<id>/`, so a
saved product, profile, stock adjustment or publish is visible on the next
storefront request — and only that tenant's entries are touched (verified by
the HTTP smoke test).

**Multi-process caveat:** the default cache handler keeps entries in the
memory of each Next.js process. With several PM2 workers, invalidation only
reaches the worker that handled the mutation; others serve their copy until
`cacheLife` expires (minutes). `ecosystem.config.cjs` therefore runs one web
instance by default; configure a shared cache handler before scaling out.

## Rendering

* Layout: theme CSS variables (6 palettes, sans/serif), header with the
  published navigation, footer with address and social links, sitewide
  `Organization`/`LocalBusiness` + `WebSite` JSON-LD.
* Pages: home and custom pages (sections), `/produk` (paginated with
  `?halaman=`), `/produk/{slug}`, `/kategori/{slug}`, `/kontak`, the 404 page,
  `/robots.txt`, `/sitemap.xml`, `/llms.txt`. SEO details: [seo-geo.md](seo-geo.md).
* The first section of a page carries the `h1`. Sections whose data is
  missing (no products, deleted image, no contact details) render nothing.
* Images are plain `<img>` with stored width/height: uploads are already
  re-encoded WebP (max 2000 px) and served with immutable caching, so the
  `next/image` optimizer is not used. Responsive `srcset` variants are not
  generated yet.
* Before the first publish only `/` answers, with a "sedang disiapkan"
  page marked `noindex, nofollow`; `robots.txt` disallows everything.

## Dashboard

`/t/{slug}/website` (permission `website.update`; publish needs
`website.publish`): template, palette and font; pages (title, slug, menu
visibility, SEO title/description with length counters); sections (add from
the release's list, reorder, delete, edit); image upload with required alt
text; save draft, publish, open site; revision history with restore.
Server validation issues are listed with page and section position.

Not implemented: a **draft preview** (the owner sees changes only after
publishing), and drag-and-drop ordering (buttons instead).
