"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "@/lib/api-client";
import { formatRupiah } from "@/lib/format";
import { storefrontPaths } from "@/lib/storefront-paths";
import { checkoutSchema } from "@/server/modules/commerce/schemas";
import { useCart, useHydrated, type CartLine } from "./cart-store";
import { storeApi } from "./store-api";

// ── Server response shapes (validated, never cast) ──

const shippingOption = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["PICKUP", "DELIVERY"]),
  fee: z.number().nullable(),
  description: z.string().nullable(),
  areas: z.array(z.string()),
});
type ShippingOption = z.infer<typeof shippingOption>;

const quoteSchema = z.object({
  lines: z.array(
    z.object({
      variantId: z.string(),
      productName: z.string(),
      productSlug: z.string(),
      variantTitle: z.string(),
      productType: z.string(),
      unitPrice: z.number(),
      quantity: z.number(),
      lineTotal: z.number(),
      available: z.number().nullable(),
      image: z.string().nullable(),
    }),
  ),
  unavailable: z.array(z.string()),
  subtotal: z.number(),
  needsShipping: z.boolean(),
  shippingOptions: z.array(shippingOption),
  channels: z.object({ whatsapp: z.boolean(), online: z.boolean() }),
  checkoutNote: z.string().nullable(),
});
type Quote = z.infer<typeof quoteSchema>;

const placedSchema = z.object({
  order: z.object({
    number: z.string(),
    statusUrl: z.string(),
    whatsappUrl: z.string().nullable(),
    paymentUrl: z.string().nullable(),
  }),
});
type Placed = z.infer<typeof placedSchema>["order"];

// ── Form ──

type FormValues = {
  channel: "WHATSAPP" | "ONLINE";
  name: string;
  phone: string;
  email: string;
  shippingMethodId: string;
  line: string;
  city: string;
  province: string;
  postalCode: string;
  note: string;
  website: string;
};

/** Form field for each checkoutSchema path, so client and server share one schema. */
const FIELD_OF: Record<string, keyof FormValues> = {
  "customer.name": "name",
  "customer.phone": "phone",
  "customer.email": "email",
  shippingMethodId: "shippingMethodId",
  "address.line": "line",
  "address.city": "city",
  "address.province": "province",
  "address.postalCode": "postalCode",
  note: "note",
  channel: "channel",
};

type Context = {
  lines: CartLine[];
  quote: Quote | null;
  selected: ShippingOption | null;
};

function payloadOf(v: FormValues, ctx: Context) {
  const delivery = ctx.selected?.kind === "DELIVERY";
  return {
    lines: ctx.lines.map((l) => ({
      variantId: l.variantId,
      quantity: l.quantity,
    })),
    channel: v.channel,
    customer: { name: v.name, phone: v.phone, email: v.email },
    shippingMethodId: ctx.quote?.needsShipping ? v.shippingMethodId || null : null,
    address: delivery
      ? {
          line: v.line,
          city: v.city,
          province: v.province,
          postalCode: v.postalCode,
        }
      : null,
    note: v.note,
    expectedTotal: (ctx.quote?.subtotal ?? 0) + (ctx.selected?.fee ?? 0),
    website: v.website,
  };
}

/** Client-side check with the server's own schema; returns field messages (empty = valid). */
function validate(values: FormValues, ctx: Context): Partial<Record<keyof FormValues, string>> {
  const errors: Partial<Record<keyof FormValues, string>> = {};
  const parsed = checkoutSchema.safeParse(payloadOf(values, ctx));
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = FIELD_OF[issue.path.join(".")];
      if (field && !errors[field]) errors[field] = issue.message;
    }
  }
  if (ctx.quote?.needsShipping && !values.shippingMethodId) errors.shippingMethodId = "Pilih cara pengiriman.";
  return errors;
}

export function CheckoutView({ businessName }: { businessName: string }) {
  const hydrated = useHydrated();
  const lines = useCart((s) => s.lines);
  const { setQuantity, remove, clear } = useCart.getState();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [placed, setPlaced] = useState<Placed | null>(null);
  // Bumped to re-run the quote after a failed checkout (price or stock changed).
  const [refreshNonce, setRefreshNonce] = useState(0);

  const form = useForm<FormValues>({
    defaultValues: {
      channel: "WHATSAPP",
      name: "",
      phone: "",
      email: "",
      shippingMethodId: "",
      line: "",
      city: "",
      province: "",
      postalCode: "",
      note: "",
      website: "",
    },
  });
  const channel = useWatch({ control: form.control, name: "channel" });
  const shippingMethodId = useWatch({ control: form.control, name: "shippingMethodId" });
  const selected = quote?.shippingOptions.find((o) => o.id === shippingMethodId) ?? null;

  const cartKey = useMemo(() => lines.map((l) => `${l.variantId}:${l.quantity}`).join(","), [lines]);

  // Re-price from the server whenever the cart changes (debounced; stale responses dropped).
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const current = useCart.getState().lines;
      if (current.length === 0) {
        setQuote(null);
        return;
      }
      try {
        const q = await storeApi("keranjang", { lines: current.map((l) => ({ variantId: l.variantId, quantity: l.quantity })) }, quoteSchema);
        if (cancelled) return;
        setQuoteError(null);
        setQuote(q);
        if (q.unavailable.length) setNotice(`${q.unavailable.length} produk dihapus dari keranjang karena sudah tidak dijual.`);
        useCart.getState().sync(
          q.lines.map((l) => ({ variantId: l.variantId, name: l.productName, variantTitle: l.variantTitle, slug: l.productSlug, price: l.unitPrice, image: l.image })),
          q.unavailable,
        );
      } catch (e) {
        if (!cancelled) setQuoteError(e instanceof ApiError ? e.message : "Gagal memuat keranjang.");
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [hydrated, cartKey, refreshNonce]);

  // Default the channel to one that is actually available.
  useEffect(() => {
    if (!quote) return;
    if (channel === "WHATSAPP" && !quote.channels.whatsapp && quote.channels.online) form.setValue("channel", "ONLINE");
    if (channel === "ONLINE" && !quote.channels.online && quote.channels.whatsapp) form.setValue("channel", "WHATSAPP");
  }, [quote, channel, form]);

  async function onSubmit(values: FormValues) {
    setNotice(null);
    const invalid = Object.entries(validate(values, { lines, quote, selected }));
    if (invalid.length) {
      for (const [field, message] of invalid) if (isField(field)) form.setError(field, { message });
      return;
    }
    try {
      const { order } = await storeApi("checkout", payloadOf(values, { lines, quote, selected }), placedSchema);
      clear();
      if (order.paymentUrl) {
        window.location.assign(order.paymentUrl);
        return;
      }
      setPlaced(order);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      const reason = e.details?.reason;
      if (reason === "PRICE_CHANGED" || reason === "UNAVAILABLE") {
        setNotice(`${e.message} Keranjang sudah diperbarui; periksa lalu kirim lagi.`);
        setRefreshNonce((n) => n + 1);
        return;
      }
      const field = typeof e.details?.field === "string" ? e.details.field : null;
      if (field === "shippingMethodId") form.setError("shippingMethodId", { message: e.message });
      else if (field === "address") form.setError("line", { message: e.message });
      else form.setError("root", { message: e.message });
    }
  }

  if (placed) return <Placed order={placed} businessName={businessName} />;
  if (!hydrated) return <p className="text-neutral-500">Memuat keranjang…</p>;
  if (lines.length === 0) {
    return (
      <div className="space-y-4 rounded-[var(--store-radius)] border bg-white p-6">
        {notice && <p className="text-sm text-amber-700">{notice}</p>}
        <p>Keranjang Anda masih kosong.</p>
        <Link href={storefrontPaths.products()} className="font-medium text-[var(--store-accent)] underline">
          Lihat produk
        </Link>
      </div>
    );
  }

  const fee = selected?.fee ?? 0;
  const total = (quote?.subtotal ?? 0) + fee;
  const feePending = selected?.kind === "DELIVERY" && selected.fee === null;
  const noChannel = quote && !quote.channels.whatsapp && !quote.channels.online;
  const { errors, isSubmitting } = form.formState;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_24rem]">
      <section aria-labelledby="cart-heading" className="space-y-4">
        <h2 id="cart-heading" className="text-lg font-semibold">
          Isi keranjang
        </h2>
        {notice && (
          <p role="alert" className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
            {notice}
          </p>
        )}
        {quoteError && (
          <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
            {quoteError}
          </p>
        )}
        <ul className="divide-y rounded-[var(--store-radius)] border bg-white">
          {lines.map((l) => {
            const q = quote?.lines.find((x) => x.variantId === l.variantId);
            const short = q && q.available !== null && q.available < l.quantity;
            return (
              <li key={l.variantId} className="flex gap-3 p-3">
                {l.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- media is pre-resized (see StoreImage)
                  <img src={l.image} alt="" width={64} height={64} className="size-16 rounded-md border object-cover" />
                ) : (
                  <div className="size-16 rounded-md bg-[var(--store-accent-soft)]" aria-hidden />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <Link href={storefrontPaths.product(l.slug)} className="line-clamp-2 font-medium hover:underline">
                    {l.name}
                  </Link>
                  {l.variantTitle && <p className="text-sm text-neutral-500">{l.variantTitle}</p>}
                  <p className="text-sm">{formatRupiah(q?.unitPrice ?? l.price)}</p>
                  {short && <p className="text-sm text-red-700">{q.available === 0 ? "Stok habis." : `Stok tersisa ${q.available}.`}</p>}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <QuantityInput value={l.quantity} max={q?.available ?? undefined} onChange={(n) => setQuantity(l.variantId, n)} label={`Jumlah ${l.name}`} />
                  <button type="button" onClick={() => remove(l.variantId)} className="text-sm text-neutral-500 underline hover:text-red-700">
                    Hapus
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        {quote?.checkoutNote && <p className="text-sm whitespace-pre-line text-neutral-600">{quote.checkoutNote}</p>}
      </section>

      <form
        onSubmit={form.handleSubmit(onSubmit)}
        noValidate
        className="space-y-5 rounded-[var(--store-radius)] border bg-white p-4"
        aria-labelledby="checkout-heading"
      >
        <h2 id="checkout-heading" className="text-lg font-semibold">
          Data pemesan
        </h2>

        {noChannel && <p className="text-sm text-red-700">Toko ini sedang tidak menerima pesanan.</p>}

        {quote && quote.channels.whatsapp && quote.channels.online && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Cara memesan</legend>
            <Choice
              {...form.register("channel")}
              value="WHATSAPP"
              title="Pesan lewat WhatsApp"
              detail="Penjual mengonfirmasi pesanan dan cara bayar lewat WhatsApp."
            />
            <Choice {...form.register("channel")} value="ONLINE" title="Bayar online" detail="Transfer bank, e-wallet, atau QRIS melalui halaman pembayaran." />
          </fieldset>
        )}

        <TextField label="Nama" error={errors.name?.message} autoComplete="name" {...form.register("name")} />
        <TextField
          label="Nomor WhatsApp"
          error={errors.phone?.message}
          autoComplete="tel"
          inputMode="tel"
          placeholder="0812-3456-7890"
          {...form.register("phone")}
        />
        <TextField label="Email (opsional)" error={errors.email?.message} autoComplete="email" type="email" {...form.register("email")} />

        {quote?.needsShipping && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Pengiriman</legend>
            {quote.shippingOptions.length === 0 && <p className="text-sm text-red-700">Penjual belum mengatur cara pengiriman.</p>}
            {quote.shippingOptions.map((o) => {
              const disabled = channel === "ONLINE" && o.kind === "DELIVERY" && o.fee === null;
              return (
                <Choice
                  key={o.id}
                  {...form.register("shippingMethodId")}
                  value={o.id}
                  disabled={disabled}
                  title={`${o.name} — ${o.kind === "PICKUP" ? "ambil sendiri" : o.fee === null ? "ongkir dikonfirmasi penjual" : o.fee === 0 ? "gratis" : formatRupiah(o.fee)}`}
                  detail={[o.description, o.areas.length ? `Hanya untuk: ${o.areas.join(", ")}` : null, disabled ? "Tidak tersedia untuk bayar online." : null]
                    .filter(Boolean)
                    .join(" · ")}
                />
              );
            })}
            {errors.shippingMethodId && <p className="text-sm text-red-700">{errors.shippingMethodId.message}</p>}
          </fieldset>
        )}

        {selected?.kind === "DELIVERY" && (
          <div className="space-y-3">
            <TextField label="Alamat lengkap" error={errors.line?.message} autoComplete="street-address" multiline {...form.register("line")} />
            <TextField label="Kota/kabupaten" error={errors.city?.message} autoComplete="address-level2" {...form.register("city")} />
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Provinsi" error={errors.province?.message} autoComplete="address-level1" {...form.register("province")} />
              <TextField label="Kode pos" error={errors.postalCode?.message} autoComplete="postal-code" inputMode="numeric" {...form.register("postalCode")} />
            </div>
          </div>
        )}

        <TextField label="Catatan (opsional)" error={errors.note?.message} multiline {...form.register("note")} />
        {/* Honeypot: hidden from people, filled in by naive bots. */}
        <div aria-hidden className="absolute -left-[9999px]">
          <label>
            Website
            <input tabIndex={-1} autoComplete="off" {...form.register("website")} />
          </label>
        </div>

        <dl className="space-y-1 border-t pt-4 text-sm">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd>{quote ? formatRupiah(quote.subtotal) : "…"}</dd>
          </div>
          {quote?.needsShipping && (
            <div className="flex justify-between">
              <dt>Ongkir</dt>
              <dd>{!selected ? "—" : feePending ? "dikonfirmasi penjual" : fee === 0 ? "Gratis" : formatRupiah(fee)}</dd>
            </div>
          )}
          <div className="flex justify-between text-base font-semibold">
            <dt>Total</dt>
            <dd>
              {quote ? formatRupiah(total) : "…"}
              {feePending && " + ongkir"}
            </dd>
          </div>
        </dl>

        {errors.root && (
          <p role="alert" className="text-sm text-red-700">
            {errors.root.message}
          </p>
        )}
        <button
          type="submit"
          disabled={!quote || !!noChannel || isSubmitting}
          className="inline-flex h-11 w-full items-center justify-center rounded-[var(--store-radius)] bg-[var(--store-accent)] px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          {isSubmitting ? "Memproses…" : channel === "ONLINE" ? "Lanjut ke pembayaran" : "Buat pesanan"}
        </button>
        <p className="text-xs text-neutral-500">Stok dan harga diperiksa ulang saat pesanan dibuat.</p>
      </form>
    </div>
  );
}

function Placed({ order, businessName }: { order: Placed; businessName: string }) {
  return (
    <div className="max-w-xl space-y-4 rounded-[var(--store-radius)] border bg-white p-6">
      <h2 className="text-xl font-semibold">Pesanan {order.number} dibuat</h2>
      {order.whatsappUrl ? (
        <>
          <p>Langkah terakhir: kirim ringkasan pesanan ke WhatsApp {businessName} agar penjual bisa mengonfirmasi.</p>
          <a
            href={order.whatsappUrl}
            target="_blank"
            rel="noopener"
            className="inline-flex h-11 items-center justify-center rounded-[var(--store-radius)] bg-[var(--store-accent)] px-5 text-sm font-semibold text-white hover:opacity-90"
          >
            Kirim pesanan lewat WhatsApp
          </a>
        </>
      ) : (
        <p>Pesanan Anda sudah kami terima.</p>
      )}
      <p className="text-sm text-neutral-600">
        Simpan tautan status pesanan ini:{" "}
        <a href={order.statusUrl} className="font-medium break-all text-[var(--store-accent)] underline">
          {order.statusUrl}
        </a>
      </p>
    </div>
  );
}

function QuantityInput({ value, max, onChange, label }: { value: number; max?: number; onChange: (n: number) => void; label: string }) {
  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label={label}
      min={1}
      max={max && max > 0 ? max : undefined}
      value={value}
      onChange={(e) => onChange(Number(e.target.value) || 1)}
      className="h-9 w-20 rounded-md border px-2 text-right"
    />
  );
}

type ChoiceProps = React.ComponentProps<"input"> & {
  title: string;
  detail?: string;
};

function Choice({ title, detail, ...input }: ChoiceProps) {
  return (
    <label className="flex cursor-pointer gap-3 rounded-[var(--store-radius)] border p-3 has-checked:border-[var(--store-accent)] has-checked:bg-[var(--store-accent-soft)] has-disabled:cursor-not-allowed has-disabled:opacity-50">
      <input type="radio" className="mt-1 accent-[var(--store-accent)]" {...input} />
      <span className="space-y-0.5">
        <span className="block text-sm font-medium">{title}</span>
        {detail && <span className="block text-xs text-neutral-500">{detail}</span>}
      </span>
    </label>
  );
}

type TextFieldProps = (React.ComponentProps<"input"> & React.ComponentProps<"textarea">) & {
  label: string;
  error?: string;
  multiline?: boolean;
};

function TextField({ label, error, multiline, ...props }: TextFieldProps) {
  const id = useId();
  const cls = "w-full rounded-[var(--store-radius)] border px-3 py-2 aria-invalid:border-red-600";
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {multiline ? (
        <textarea id={id} rows={3} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} className={cls} {...props} />
      ) : (
        <input id={id} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} className={`h-11 ${cls}`} {...props} />
      )}
      {error && (
        <p id={`${id}-err`} className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

const FORM_FIELDS = new Set<string>(Object.values(FIELD_OF));
function isField(name: string): name is keyof FormValues {
  return FORM_FIELDS.has(name);
}
