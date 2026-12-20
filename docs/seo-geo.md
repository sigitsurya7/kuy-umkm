# SEO & GEO

**Status: implemented (Phase 5)**, except where marked *not implemented*.
Code: `src/server/modules/seo/seo.ts` (pure builders),
`seo/checklist.service.ts`, storefront pages in `src/app/site/[tenantId]/`.

What the platform can promise: tenant sites that are crawlable, fast,
semantically structured, consistent, and honest. What it cannot promise:
rankings, indexing, or citations by search engines or AI systems. The
dashboard never shows claims it cannot verify.

## One source of truth per fact

| Fact | Source | Used by |
|---|---|---|
| Business name, address, phone, hours, socials | `business_profiles` | header, footer, contact page, Organization/LocalBusiness JSON-LD, llms.txt, meta defaults |
| Product name, price, availability, specs, images | catalog + inventory balances | product page, Product/Service JSON-LD, sitemap, OG tags |
| Page content | published `website_revisions` | page, FAQPage only for FAQs on that page |
| Canonical origin | primary ACTIVE `tenant_domains` row | canonical, OG url, sitemap, robots `Sitemap:` line, llms.txt |

Page components and JSON-LD builders read the same view models
(`BusinessVM`, `ProductVM` from `storefront.service.ts`), so structured data
cannot disagree with what is rendered. Tests: #12 in [testing.md](testing.md).

## Technical SEO (automatic)

* Server-rendered HTML; content never depends on client JavaScript.
* Metadata is always in `<head>`: `htmlLimitedBots: /.*/` in
  `next.config.ts` makes Next.js resolve metadata before streaming for every
  user agent (Google ignores `rel=canonical` in `<body>`, where streamed
  metadata would otherwise go). Storefront metadata reads cached loaders.
* Titles: home `{business} · {tagline}`, others `{page} · {business}`, or the
  owner's SEO title. Descriptions: the owner's SEO description, else real
  content (tagline / business description / first paragraph / product
  summary), cut at 155 characters on a word boundary; omitted when there is
  no text — never generic filler.
* Canonical: always the primary domain. A non-primary ACTIVE host answers
  301 to the primary host; unknown or unverified hosts answer 404.
  Since Phase 7 the owner can make a verified custom domain primary (*Domain*
  page): from the next request the platform subdomain 301s to it and
  canonical, sitemap, robots and llms.txt use it. Removing it switches back
  to the platform subdomain. Pending or failed domains never serve content,
  so search engines cannot index a host the tenant has not proven.
* URLs: lower-case slugs, no trailing slash (Next.js 308), slug changes
  write a 301 (`url_redirects`), unknown paths and draft/archived/deleted
  products return a real **404** status (decided in the proxy).
* Pagination `?halaman=N`: canonical includes the page number for N > 1;
  invalid values render `noindex, follow`. Other query parameters are
  ignored and the canonical points to the clean URL. Empty categories are
  reachable but `noindex` and absent from the sitemap.
* `sitemap.xml`: home, `/produk`, `/kontak`, published custom pages,
  categories with published products, published products — on the primary
  domain, `lastmod` from real update/publish times. 404 before the first
  publish. *Not implemented:* sitemap index above 50,000 URLs.
* `robots.txt`: before the first publish `Disallow: /`; afterwards allow
  everything except `/keranjang`, `/pesanan/` (buyer order pages) and `/api/`
  (storefront API), plus the `Sitemap:` line. Cart and order pages are also
  `noindex` and never in the sitemap. The dashboard and API are never served on storefront hosts.
* Images: stored width/height (no layout shift), lazy loading except the
  first/hero image, alt text required (products and website sections).

## Structured data (JSON-LD)

* Every page: `WebSite` and `Organization` — or a `LocalBusiness` subtype
  (from the business category) **only when address and city exist**.
  Telephone, address, geo, opening hours, `sameAs`, `areaServed` appear only
  when filled in.
* Products (PHYSICAL/DIGITAL): `Product` + `Offer`/`AggregateOffer` (IDR),
  availability from inventory (`InStock`/`OutOfStock`; untracked items are
  `InStock`), SKU for single-variant products, attributes as
  `additionalProperty`. Services: `Service`, never `Product`.
* `BreadcrumbList` mirroring the visible breadcrumb (category and product pages).
* `FAQPage` only on pages that render a FAQ section, with exactly its items.
  (Google currently shows FAQ rich results only for some sites; the markup is
  still valid schema.org describing visible content.)
* `AggregateRating` / `Review`: **never emitted** — the platform has no
  verified reviews. Tested.
* All JSON-LD is serialized with `<` escaped, so content cannot break out of
  the script tag.

*Not done:* manual validation with Google's Rich Results Test (needs a
public URL; record results in testing.md when performed).

## GEO (generative engine optimization)

Same HTML for every client. The levers are clarity and consistency: semantic
landmarks, one `h1`, real lists/tables for variants and specifications,
explicit prices and availability, one business identity record.

`/llms.txt` (per tenant, default on, toggle in *SEO & AI*): business
summary, facts (category, address, service areas, contacts), main pages,
categories with products, published product count. Only published data.
404 when disabled or unpublished. Presented in the dashboard as a discovery
aid, not a ranking factor.

## Checklist (dashboard *SEO & AI*)

Rule-based, deterministic, **no composite score**. Each rule shows status
(Beres / Perlu dilengkapi / Penting), what it checks, offending items (max
10 named) and a link to fix it. Thresholds live in `CHECKLIST_THRESHOLDS`.

| Rule | Status when not met | Threshold |
|---|---|---|
| Website published | Penting | a published revision exists |
| Unpublished draft changes | Perlu dilengkapi | draft newer than the live revision |
| Page SEO descriptions | Perlu dilengkapi | every published page has its own |
| Business description | Perlu dilengkapi | ≥ 50 characters |
| Address | Perlu dilengkapi | address line and city |
| Contact | Perlu dilengkapi | WhatsApp or phone |
| Opening hours | Perlu dilengkapi | at least one day |
| Logo | Perlu dilengkapi | uploaded |
| Published products | Penting | ≥ 1 published product with an active variant |
| Product photos | Perlu dilengkapi | every published product has ≥ 1 image |
| Product text | Perlu dilengkapi | summary or description ≥ 50 characters |
| Unique product titles | Perlu dilengkapi | no two products share a title (SEO title or name) |
| Primary domain | Penting | an ACTIVE primary domain |

The "Teknis otomatis" item lists what the platform generates; it is a
statement of what exists, not a measured result.

*Not implemented:* Search Console connection (indexing status is not shown
at all rather than guessed), broken-internal-link and redirect-chain
crawling (redirects are kept one hop by construction).
