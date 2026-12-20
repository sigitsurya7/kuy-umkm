import Link from "next/link";
import { cn } from "cn";
import { formatIndonesianPhone } from "@/lib/phone";
import { storefrontPaths } from "@/lib/storefront-paths";
import { WEEKDAYS } from "@/server/modules/business/categories";
import type { BusinessVM } from "@/server/modules/seo/seo";
import type { MediaMap, ProductCardVM, SiteVM } from "@/server/modules/storefront/storefront.service";
import type { Section, SectionOf } from "@/server/modules/website/sections";
import type { TemplateKey } from "@/server/modules/website/templates";
import { Container, ProductGrid, StoreButton, StoreImage, whatsappUrl } from "./parts";

/**
 * Renders a page's sections for the template release it was published
 * with. Section components only display stored content and real business
 * or catalog data; a section whose data is missing (no products, deleted
 * image, no contact details) renders nothing rather than placeholder text.
 */

export type SectionData = { products: Record<string, ProductCardVM[]>; media: MediaMap };

type Ctx = { template: TemplateKey; site: SiteVM; data: SectionData; firstSectionId: string | null };

export function Sections({ sections, site, data, template }: { sections: Section[]; site: SiteVM; data: SectionData; template: TemplateKey }) {
  const ctx: Ctx = { template, site, data, firstSectionId: sections[0]?.id ?? null };
  return (
    <>
      {sections.map((s) => (
        <SectionSwitch key={s.id} section={s} ctx={ctx} />
      ))}
    </>
  );
}

function SectionSwitch({ section: s, ctx }: { section: Section; ctx: Ctx }) {
  switch (s.type) {
    case "hero":
      return <Hero s={s} ctx={ctx} />;
    case "text":
      return <TextBlock s={s} ctx={ctx} />;
    case "products":
      return <Products s={s} ctx={ctx} />;
    case "categories":
      return <Categories s={s} ctx={ctx} />;
    case "faq":
      return <Faq s={s} ctx={ctx} />;
    case "contact":
      return <ContactBlock s={s} ctx={ctx} />;
    case "imageText":
      return <ImageText s={s} ctx={ctx} />;
  }
}

const heading = (template: TemplateKey) => cn("text-2xl font-semibold tracking-tight text-neutral-900 sm:text-3xl", template === "hangat" && "font-[family-name:var(--store-heading-font)] text-center");

/** The first section of a page carries the page's <h1>; later ones use <h2>. */
function Heading({ ctx, id, children, className }: { ctx: Ctx; id: string; children: React.ReactNode; className?: string }) {
  const Tag = ctx.firstSectionId === id ? "h1" : "h2";
  return <Tag className={cn(heading(ctx.template), className)}>{children}</Tag>;
}

function Hero({ s, ctx }: { s: SectionOf<"hero">; ctx: Ctx }) {
  const img = s.image ? ctx.data.media[s.image.mediaId] : undefined;
  const b = ctx.site.business;
  const action = heroAction(s, b);
  const centered = ctx.template === "hangat";
  return (
    <section className={cn("bg-[var(--store-accent-soft)]", centered ? "py-14 sm:py-20" : "py-10 sm:py-16")}>
      <Container className={cn("grid items-center gap-8", img && !centered && "md:grid-cols-2")}>
        <div className={cn("space-y-4", centered && "mx-auto max-w-2xl text-center")}>
          <Heading ctx={ctx} id={s.id} className="text-3xl sm:text-4xl">
            {s.heading}
          </Heading>
          {s.subheading && <p className="text-base text-neutral-700 sm:text-lg">{s.subheading}</p>}
          {action && (
            <div className={cn("pt-2", centered && "flex justify-center")}>
              <StoreButton href={action.href} {...(action.external && { target: "_blank", rel: "noopener" })}>
                {action.label}
              </StoreButton>
            </div>
          )}
        </div>
        {img && s.image && (
          <StoreImage
            src={img.url}
            alt={s.image.alt}
            width={img.width}
            height={img.height}
            priority
            className={cn("w-full rounded-[var(--store-radius)] object-cover", centered ? "mx-auto max-h-[420px] max-w-3xl" : "max-h-[460px]")}
          />
        )}
      </Container>
    </section>
  );
}

function heroAction(s: SectionOf<"hero">, b: BusinessVM): { href: string; label: string; external: boolean } | null {
  switch (s.action) {
    case "none":
      return null;
    case "products":
      return { href: storefrontPaths.products(), label: s.actionLabel || "Lihat produk", external: false };
    case "contact":
      return { href: storefrontPaths.contact(), label: s.actionLabel || "Hubungi kami", external: false };
    case "whatsapp": {
      const href = whatsappUrl(b.whatsappNumber);
      return href ? { href, label: s.actionLabel || "Chat lewat WhatsApp", external: true } : null;
    }
  }
}

function TextBlock({ s, ctx }: { s: SectionOf<"text">; ctx: Ctx }) {
  return (
    <section className="py-10">
      <Container className="max-w-3xl space-y-4">
        {s.heading && (
          <Heading ctx={ctx} id={s.id}>
            {s.heading}
          </Heading>
        )}
        {s.blocks.map((block, i) =>
          block.type === "paragraph" ? (
            <p key={i} className="leading-relaxed whitespace-pre-line text-neutral-700">
              {block.text}
            </p>
          ) : (
            <ul key={i} className="list-disc space-y-1 pl-5 text-neutral-700">
              {block.items.map((item, j) => (
                <li key={j}>{item}</li>
              ))}
            </ul>
          ),
        )}
      </Container>
    </section>
  );
}

function Products({ s, ctx }: { s: SectionOf<"products">; ctx: Ctx }) {
  const cards = ctx.data.products[s.id] ?? [];
  if (cards.length === 0) return null;
  const category = s.source === "category" ? ctx.site.categories.find((c) => c.id === s.categoryId) : undefined;
  const more = category ? storefrontPaths.category(category.slug) : storefrontPaths.products();
  return (
    <section className="py-10">
      <Container className="space-y-6">
        <div className={cn("flex items-end justify-between gap-4", ctx.template === "hangat" && "flex-col items-center")}>
          <Heading ctx={ctx} id={s.id}>
            {s.heading}
          </Heading>
          <Link href={more} className="text-sm font-medium text-[var(--store-accent)] hover:underline">
            Lihat semua
          </Link>
        </div>
        <ProductGrid cards={cards} />
      </Container>
    </section>
  );
}

function Categories({ s, ctx }: { s: SectionOf<"categories">; ctx: Ctx }) {
  const categories = ctx.site.categories.filter((c) => c.productCount > 0);
  if (categories.length === 0) return null;
  return (
    <section className="py-10">
      <Container className="space-y-6">
        <Heading ctx={ctx} id={s.id}>
          {s.heading}
        </Heading>
        <ul className={cn("flex flex-wrap gap-2", ctx.template === "hangat" && "justify-center")}>
          {categories.map((c) => (
            <li key={c.id}>
              <Link
                href={storefrontPaths.category(c.slug)}
                className="inline-flex items-center gap-2 rounded-full border bg-white px-4 py-2 text-sm text-neutral-800 hover:border-[var(--store-accent)] hover:text-[var(--store-accent)]"
              >
                {c.name}
                <span className="text-xs text-neutral-500">{c.productCount}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

function Faq({ s, ctx }: { s: SectionOf<"faq">; ctx: Ctx }) {
  return (
    <section className="py-10">
      <Container className="max-w-3xl space-y-6">
        <Heading ctx={ctx} id={s.id}>
          {s.heading}
        </Heading>
        <div className="divide-y rounded-[var(--store-radius)] border bg-white">
          {s.items.map((item, i) => (
            <details key={i} className="group p-4" open={i === 0}>
              <summary className="cursor-pointer list-none font-medium text-neutral-900 marker:hidden">
                <span className="mr-2 inline-block text-[var(--store-accent)] transition-transform group-open:rotate-90">›</span>
                {item.question}
              </summary>
              <p className="mt-2 pl-5 leading-relaxed whitespace-pre-line text-neutral-700">{item.answer}</p>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
}

export function hasContactDetails(site: SiteVM, showHours: boolean) {
  const b = site.business;
  return !!(b.address.line || b.address.city || b.whatsappNumber || b.phone || b.email || b.serviceAreas.length || (showHours && b.openingHours.length));
}

export function ContactDetails({ site, showHours }: { site: SiteVM; showHours: boolean }) {
  const b = site.business;
  const address = [b.address.line, b.address.city, b.address.province, b.address.postalCode].filter(Boolean).join(", ");
  const wa = whatsappUrl(b.whatsappNumber);
  const rows: { label: string; value: React.ReactNode }[] = [];
  if (address) rows.push({ label: "Alamat", value: address });
  if (wa && b.whatsappNumber)
    rows.push({ label: "WhatsApp", value: <a className="text-[var(--store-accent)] hover:underline" href={wa} target="_blank" rel="noopener">{formatIndonesianPhone(b.whatsappNumber)}</a> });
  if (b.phone) rows.push({ label: "Telepon", value: <a className="hover:underline" href={`tel:+${b.phone}`}>{formatIndonesianPhone(b.phone)}</a> });
  if (b.email) rows.push({ label: "Email", value: <a className="hover:underline" href={`mailto:${b.email}`}>{b.email}</a> });
  if (b.serviceAreas.length) rows.push({ label: "Area layanan", value: b.serviceAreas.join(", ") });
  const hours = showHours ? b.openingHours : [];
  if (rows.length === 0 && hours.length === 0) return null;
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      {rows.length > 0 && (
        <dl className="space-y-3 text-sm">
          {rows.map((r) => (
            <div key={r.label}>
              <dt className="text-neutral-500">{r.label}</dt>
              <dd className="text-neutral-900">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {hours.length > 0 && (
        <div className="text-sm">
          <p className="text-neutral-500">Jam buka ({site.timezoneLabel})</p>
          <table className="mt-1">
            <tbody>
              {WEEKDAYS.map(([day, name]) => {
                const h = hours.find((x) => x.day === day);
                return (
                  <tr key={day}>
                    <th scope="row" className="py-0.5 pr-6 text-left font-normal text-neutral-700">
                      {name}
                    </th>
                    <td className="py-0.5 text-neutral-900">{h ? `${h.opens}–${h.closes}` : "Tutup"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ContactBlock({ s, ctx }: { s: SectionOf<"contact">; ctx: Ctx }) {
  if (!hasContactDetails(ctx.site, s.showHours)) return null;
  return (
    <section className="py-10">
      <Container className="max-w-4xl space-y-6">
        <Heading ctx={ctx} id={s.id}>
          {s.heading}
        </Heading>
        <div className="rounded-[var(--store-radius)] border bg-white p-5">
          <ContactDetails site={ctx.site} showHours={s.showHours} />
        </div>
      </Container>
    </section>
  );
}

function ImageText({ s, ctx }: { s: SectionOf<"imageText">; ctx: Ctx }) {
  const img = ctx.data.media[s.image.mediaId];
  return (
    <section className="py-10">
      <Container className={cn("grid items-center gap-8", img && "md:grid-cols-2")}>
        {img && (
          <StoreImage
            src={img.url}
            alt={s.image.alt}
            width={img.width}
            height={img.height}
            className={cn("w-full rounded-[var(--store-radius)] object-cover", s.imagePosition === "right" && "md:order-2")}
          />
        )}
        <div className="space-y-3">
          <Heading ctx={ctx} id={s.id} className="text-left">
            {s.heading}
          </Heading>
          <p className="leading-relaxed whitespace-pre-line text-neutral-700">{s.text}</p>
        </div>
      </Container>
    </section>
  );
}
