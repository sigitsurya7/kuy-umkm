import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "cn";
import { formatRupiah } from "@/lib/format";
import { storefrontPaths } from "@/lib/storefront-paths";
import type { ProductCardVM } from "@/server/modules/storefront/storefront.service";

/**
 * Storefront images. Uploads are already resized and converted to WebP by
 * the media pipeline (sharp), and served from /media with immutable caching,
 * so a plain <img> with intrinsic width/height (no layout shift) is used
 * instead of the next/image optimizer.
 */
export function StoreImage({ src, alt, width, height, className, priority }: { src: string; alt: string; width: number; height: number; className?: string; priority?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- see comment above
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className={className}
    />
  );
}

export function priceLabel(min: number, max: number) {
  return min === max ? formatRupiah(min) : `${formatRupiah(min)} – ${formatRupiah(max)}`;
}

/** wa.me link with a prefilled message; null when the business has no WhatsApp number. */
export function whatsappUrl(number: string | null, message?: string) {
  if (!number) return null;
  return `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}

export function StoreButton({ className, variant = "solid", ...props }: ComponentProps<"a"> & { variant?: "solid" | "outline" }) {
  return (
    <a
      className={cn(
        "inline-flex h-11 items-center justify-center rounded-[var(--store-radius)] px-5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--store-accent)]",
        variant === "solid" ? "bg-[var(--store-accent)] text-white hover:opacity-90" : "border border-[var(--store-accent)] text-[var(--store-accent)] hover:bg-[var(--store-accent-soft)]",
        className,
      )}
      {...props}
    />
  );
}

export function ProductCard({ card }: { card: ProductCardVM }) {
  return (
    <Link href={storefrontPaths.product(card.slug)} className="group flex flex-col overflow-hidden rounded-[var(--store-radius)] border bg-white">
      <div className="aspect-square overflow-hidden bg-[var(--store-accent-soft)]">
        {card.image ? (
          <StoreImage src={card.image.url} alt={card.image.alt} width={card.image.width} height={card.image.height} className="size-full object-cover transition-transform group-hover:scale-[1.02]" />
        ) : (
          <div className="flex size-full items-center justify-center p-4 text-center text-sm text-neutral-500">{card.name}</div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <h3 className="line-clamp-2 text-sm font-medium text-neutral-900">{card.name}</h3>
        <p className="mt-auto text-sm font-semibold text-[var(--store-accent)]">
          {priceLabel(card.priceMin, card.priceMax)}
          {card.compareAtPrice !== null && card.compareAtPrice > card.priceMin && (
            <span className="ml-2 text-xs font-normal text-neutral-500 line-through">{formatRupiah(card.compareAtPrice)}</span>
          )}
        </p>
        {card.availability === "OutOfStock" && <p className="text-xs text-neutral-500">Stok habis</p>}
      </div>
    </Link>
  );
}

export function ProductGrid({ cards }: { cards: ProductCardVM[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
      {cards.map((c) => (
        <li key={c.slug} className="flex">
          <ProductCard card={c} />
        </li>
      ))}
    </ul>
  );
}

export function Container({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-6xl px-4 sm:px-6", className)} {...props} />;
}

/** JSON-LD script. Content is produced by serializeJsonLd(), which escapes "<". */
export function JsonLdScript({ json }: { json: string }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
