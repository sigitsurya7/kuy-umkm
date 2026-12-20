/**
 * Local-development demo data: fills an existing, still-empty shop with a
 * Muslim women's clothing catalogue (profile, categories, products with
 * variants and placeholder images, stock, customers, suppliers, checkout
 * settings, a few WhatsApp orders in different states, and a published
 * website). Everything goes through the normal service layer, so validation,
 * RLS, the stock ledger and the audit log behave exactly as in the dashboard.
 *
 *   npx tsx --conditions=react-server scripts/demo-muslimah.ts <tenant-slug>
 *
 * Refuses to run against a shop that already has products, and refuses to run
 * when NODE_ENV=production. The product images are generated placeholders
 * labelled "Foto contoh", not product photos.
 */
import "dotenv/config";
import sharp from "sharp";
import { disconnectDb, systemDb } from "@/server/db/clients";
import type { RequestMeta } from "@/server/modules/audit/audit.service";
import { updateBusinessProfile } from "@/server/modules/business/profile.service";
import { createCategory } from "@/server/modules/catalog/category.service";
import { createProduct, getProduct } from "@/server/modules/catalog/product.service";
import { placeOrder, quoteCart } from "@/server/modules/commerce/checkout.service";
import {
  cancelOrder,
  completeOrder,
  confirmOrder,
  listOrders,
  markOrderPaid,
  setShippingFee,
  shipOrder,
} from "@/server/modules/commerce/order.service";
import { checkoutSchema, commerceSettingsSchema, shippingMethodSchema } from "@/server/modules/commerce/schemas";
import { createShippingMethod, updateCommerceSettings } from "@/server/modules/commerce/settings.service";
import { createCustomer } from "@/server/modules/customers/customer.service";
import { customerInputSchema } from "@/server/modules/customers/schemas";
import { updateProfileSchema } from "@/server/modules/business/schemas";
import { categoryInputSchema, productInputSchema } from "@/server/modules/catalog/schemas";
import { adjustStock } from "@/server/modules/inventory/stock.service";
import { createSupplier } from "@/server/modules/inventory/supplier.service";
import { createWarehouse } from "@/server/modules/inventory/warehouse.service";
import { supplierInputSchema, warehouseInputSchema } from "@/server/modules/inventory/schemas";
import { uploadImage } from "@/server/modules/media/media.service";
import { resolveTenantContext, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { getWebsite, publishWebsite, saveWebsiteDraft } from "@/server/modules/website/website.service";

const meta: RequestMeta = { ipAddress: null, userAgent: "scripts/demo-muslimah" };

type DemoVariant = { title: string; sku: string; price: number; compareAtPrice?: number; weightGrams: number; stock: number };
type DemoProduct = {
  name: string;
  category: string;
  summary: string;
  description: string;
  attributes: [string, string][];
  colour: string;
  variants: DemoVariant[];
};

const CATEGORIES: Record<string, string> = {
  Gamis: "Gamis dan abaya untuk harian, kajian, hingga acara spesial.",
  Hijab: "Pashmina, bergo instan, segi empat, dan inner pelengkap.",
  "Tunik & Blouse": "Atasan longgar yang nyaman dipadukan dengan rok atau kulot.",
  Mukena: "Mukena travel dan mukena katun untuk ibadah di rumah maupun bepergian.",
  "Outer & Cardigan": "Lapisan luar yang ringan untuk melengkapi busana sehari-hari.",
};

/** Variant titles "Warna - Ukuran" for each colour × size. */
function grid(prefix: string, colours: string[], sizes: string[], base: Omit<DemoVariant, "title" | "sku" | "stock">, stock: (i: number) => number) {
  const out: DemoVariant[] = [];
  for (const c of colours) {
    for (const s of sizes) {
      const i = out.length;
      const code = `${prefix}-${c.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase()}-${s}`;
      out.push({ ...base, title: `${c} - ${s}`, sku: code, stock: stock(i) });
    }
  }
  return out;
}

function colours(prefix: string, names: string[], base: Omit<DemoVariant, "title" | "sku" | "stock">, stock: (i: number) => number) {
  return names.map((c, i) => ({ ...base, title: c, sku: `${prefix}-${c.replace(/^Motif /, "").replace(/[^A-Za-z]/g, "").slice(0, 4).toUpperCase()}`, stock: stock(i) }));
}

const PRODUCTS: DemoProduct[] = [
  {
    name: "Gamis Kayla Ceruty Babydoll",
    category: "Gamis",
    summary: "Gamis ceruty babydoll dengan furing, jatuh ringan dan tidak menerawang.",
    description:
      "Gamis Kayla dibuat dari ceruty babydoll premium yang ringan dan adem. Dilengkapi furing penuh, resleting depan yang ramah busui, dan saku di sisi kanan. Cocok untuk kajian, kondangan, maupun lebaran.",
    attributes: [
      ["Bahan", "Ceruty babydoll + furing jersey"],
      ["Lingkar dada", "M 100 cm, L 106 cm, XL 112 cm"],
      ["Panjang", "135–140 cm"],
      ["Fitur", "Resleting depan (busui friendly), saku"],
    ],
    colour: "#d8a7b1",
    variants: grid("GMS-KAY", ["Dusty Pink", "Mocca"], ["M", "L", "XL"], { price: 289_000, compareAtPrice: 329_000, weightGrams: 550 }, (i) => [6, 9, 4, 5, 8, 3][i]),
  },
  {
    name: "Gamis Syar'i Alesha Set Khimar",
    category: "Gamis",
    summary: "Set gamis syar'i dan khimar dua lapis dengan bahan wolfis yang tidak mudah kusut.",
    description:
      "Set Alesha terdiri dari gamis A-line dan khimar dua lapis berbahan wolfis. Potongan lebar memberi ruang gerak yang leluasa, bahannya tidak mudah kusut dan tidak perlu disetrika lama.",
    attributes: [
      ["Bahan", "Wolfis premium"],
      ["Ukuran", "All size (lingkar dada hingga 110 cm)"],
      ["Isi", "Gamis + khimar"],
    ],
    colour: "#7d8f7a",
    variants: colours("GMS-ALS", ["Navy", "Sage", "Hitam"], { price: 349_000, weightGrams: 750 }, (i) => [7, 5, 10][i]),
  },
  {
    name: "Abaya Hanna Bordir",
    category: "Gamis",
    summary: "Abaya hitam dengan bordir halus di lengan dan bagian depan.",
    description:
      "Abaya Hanna berbahan jetblack yang jatuh dan tidak panas. Bordir benang senada di lengan dan bagian depan memberi kesan mewah tanpa berlebihan.",
    attributes: [
      ["Bahan", "Jetblack"],
      ["Lingkar dada", "M 104 cm, L 110 cm, XL 116 cm"],
      ["Panjang", "140 cm"],
    ],
    colour: "#3b3540",
    variants: grid("ABY-HAN", ["Hitam"], ["M", "L", "XL"], { price: 425_000, weightGrams: 650 }, (i) => [3, 4, 2][i]),
  },
  {
    name: "Pashmina Ceruty Premium",
    category: "Hijab",
    summary: "Pashmina ceruty 180 × 75 cm, mudah dibentuk dan tidak licin.",
    description: "Pashmina ceruty premium dengan jahitan tepi yang rapi. Ukurannya cukup panjang untuk menutup dada dan mudah dibentuk tanpa banyak peniti.",
    attributes: [
      ["Bahan", "Ceruty premium"],
      ["Ukuran", "180 × 75 cm"],
    ],
    colour: "#c9b8a3",
    variants: colours("PSH-CRT", ["Hitam", "Mocca", "Dusty Pink", "Sage", "Navy"], { price: 45_000, weightGrams: 120 }, (i) => [25, 18, 20, 12, 15][i]),
  },
  {
    name: "Bergo Instan Jersey Hamidah",
    category: "Hijab",
    summary: "Bergo instan jersey dengan pet antem, praktis langsung pakai.",
    description: "Bergo Hamidah berbahan jersey premium yang lembut dan menyerap keringat. Pet antem menjaga bentuk di bagian dahi, cocok untuk aktivitas harian dan olahraga.",
    attributes: [
      ["Bahan", "Jersey premium"],
      ["Panjang depan", "60 cm"],
    ],
    colour: "#9fb2c8",
    variants: colours("BRG-HMD", ["Hitam", "Abu", "Navy", "Maroon"], { price: 39_000, weightGrams: 150 }, (i) => [30, 14, 16, 9][i]),
  },
  {
    name: "Hijab Segi Empat Voal Motif",
    category: "Hijab",
    summary: "Segi empat voal 115 × 115 cm dengan motif cetak dan tepi lasercut.",
    description: "Hijab segi empat berbahan voal yang tegak di dahi dan mudah diatur. Motif dicetak di kain, tepi dirapikan dengan lasercut.",
    attributes: [
      ["Bahan", "Voal ultrafine"],
      ["Ukuran", "115 × 115 cm"],
    ],
    colour: "#e3c6a8",
    variants: colours("SGE-VOL", ["Motif Sakura", "Motif Daun", "Motif Geometris"], { price: 65_000, compareAtPrice: 79_000, weightGrams: 110 }, (i) => [11, 8, 6][i]),
  },
  {
    name: "Inner Ciput Rajut",
    category: "Hijab",
    summary: "Ciput rajut anti pusing untuk dalaman hijab.",
    description: "Ciput rajut yang elastis dan tidak menekan kepala. Menjaga rambut tetap rapi di balik hijab.",
    attributes: [["Bahan", "Rajut spandex"]],
    colour: "#b9a89a",
    variants: colours("CPT-RJT", ["Hitam", "Putih", "Krem", "Mocca"], { price: 15_000, weightGrams: 40 }, (i) => [40, 22, 18, 20][i]),
  },
  {
    name: "Tunik Nayla Rayon",
    category: "Tunik & Blouse",
    summary: "Tunik rayon motif bunga kecil, panjang menutup pinggul.",
    description: "Tunik Nayla berbahan rayon yang adem untuk cuaca panas. Panjangnya menutup pinggul, kancing depan sampai bawah, dan lengan berkaret di pergelangan.",
    attributes: [
      ["Bahan", "Rayon premium"],
      ["Panjang", "95 cm"],
    ],
    colour: "#a9c4b5",
    variants: grid("TNK-NAY", ["Sage"], ["M", "L", "XL"], { price: 159_000, weightGrams: 300 }, (i) => [5, 7, 4][i]),
  },
  {
    name: "Blouse Zahra Crinkle",
    category: "Tunik & Blouse",
    summary: "Blouse crinkle airflow yang tidak perlu disetrika.",
    description: "Blouse Zahra berbahan crinkle airflow bertekstur yang tetap rapi tanpa disetrika. Potongan longgar dengan lengan balon.",
    attributes: [
      ["Bahan", "Crinkle airflow"],
      ["Ukuran", "All size (lingkar dada hingga 112 cm)"],
    ],
    colour: "#efe4d6",
    variants: colours("BLS-ZHR", ["Putih", "Mocca", "Hitam"], { price: 129_000, weightGrams: 250 }, (i) => [9, 6, 8][i]),
  },
  {
    name: "Mukena Travel Parasut Aisyah",
    category: "Mukena",
    summary: "Mukena parasut ringan dengan tas kecil, pas untuk bepergian.",
    description: "Mukena Aisyah berbahan parasut halus yang ringan dan cepat kering. Dilipat ke dalam tas serut kecil sehingga muat di tas kerja atau ransel.",
    attributes: [
      ["Bahan", "Parasut premium"],
      ["Isi", "Atasan, bawahan, tas serut"],
    ],
    colour: "#c3b3d6",
    variants: colours("MKN-AIS", ["Lilac", "Mint", "Abu"], { price: 179_000, weightGrams: 400 }, (i) => [8, 6, 5][i]),
  },
  {
    name: "Mukena Katun Bordir Premium",
    category: "Mukena",
    summary: "Mukena katun Jepang dengan bordir di tepi wajah dan bawahan.",
    description: "Mukena katun Jepang yang adem dan tidak menerawang. Bordir halus di tepi wajah dan bawahan, cocok sebagai hadiah atau seserahan.",
    attributes: [
      ["Bahan", "Katun Jepang"],
      ["Isi", "Atasan, bawahan, sajadah, tas"],
    ],
    colour: "#e8e1d3",
    variants: colours("MKN-KTN", ["Putih", "Krem"], { price: 315_000, weightGrams: 900 }, (i) => [4, 3][i]),
  },
  {
    name: "Cardigan Rajut Sabrina",
    category: "Outer & Cardigan",
    summary: "Cardigan rajut panjang selutut dengan saku depan.",
    description: "Cardigan Sabrina berbahan rajut halus yang tidak gatal. Panjang selutut dengan dua saku di depan, cocok dipadukan dengan gamis polos atau tunik.",
    attributes: [
      ["Bahan", "Rajut premium"],
      ["Panjang", "100 cm"],
    ],
    colour: "#b6a58c",
    variants: colours("CDG-SBR", ["Krem", "Hitam", "Sage"], { price: 149_000, weightGrams: 450 }, (i) => [6, 5, 0][i]),
  },
];

function escapeXml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "&apos;");
}

/** A labelled placeholder (never presented as a real product photo). */
async function placeholder(title: string, colour: string, width = 800, height = 1000): Promise<File> {
  const words = title.split(" ");
  const lines: string[] = [];
  for (const w of words) {
    const last = lines.at(-1);
    if (last && (last + " " + w).length <= 18) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  const startY = height / 2 - ((lines.length - 1) * 64) / 2;
  const text = lines
    .map((l, i) => `<text x="50%" y="${startY + i * 64}" text-anchor="middle" font-family="Georgia, serif" font-size="54" fill="#ffffff">${escapeXml(l)}</text>`)
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="${colour}"/>
    <rect x="40" y="40" width="${width - 80}" height="${height - 80}" fill="none" stroke="#ffffff" stroke-opacity="0.6" stroke-width="3"/>
    ${text}
    <text x="50%" y="${height - 90}" text-anchor="middle" font-family="Arial, sans-serif" font-size="28" fill="#ffffff" fill-opacity="0.85">Foto contoh</text>
  </svg>`;
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return new File([new Uint8Array(png)], "contoh.png", { type: "image/png" });
}

async function ownerContext(slug: string): Promise<TenantContext> {
  const tenant = await systemDb().tenant.findUnique({
    where: { slug },
    select: { id: true, members: { where: { role: "OWNER" }, select: { userId: true }, take: 1 } },
  });
  if (!tenant || !tenant.members[0]) throw new Error(`Toko "${slug}" tidak ditemukan atau tidak punya pemilik.`);
  return resolveTenantContext(tenant.members[0].userId, { id: tenant.id });
}

async function orderIdByNumber(ctx: TenantContext, number: string) {
  const { rows } = await listOrders(ctx, { page: 1, q: number });
  const order = rows.find((o) => o.number === number);
  if (!order) throw new Error(`Pesanan ${number} tidak ditemukan.`);
  return order.id;
}

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Data demo tidak boleh dibuat di production.");
  const slug = process.argv[2];
  if (!slug) throw new Error("Pakai: npx tsx --conditions=react-server scripts/demo-muslimah.ts <tenant-slug>");

  const ctx = await ownerContext(slug);
  const existing = await systemDb().product.count({ where: { tenantId: ctx.tenantId, deletedAt: null } });
  if (existing > 0) throw new Error(`Toko "${slug}" sudah punya ${existing} produk; data demo hanya untuk toko kosong.`);
  console.log(`Mengisi data demo untuk ${ctx.tenantName} (${slug})…`);

  // Profile
  const cover = await uploadImage(ctx, await placeholder("Busana Muslimah Zeeva", "#8e6f86", 1600, 900));
  const logo = await uploadImage(ctx, await placeholder("Zeeva", "#6f4f68", 600, 600));
  await updateBusinessProfile(
    ctx,
    updateProfileSchema.parse({
      name: ctx.tenantName,
      tagline: "Busana muslimah yang nyaman dan anggun",
      description:
        "Toko busana muslimah di Bekasi: gamis, hijab, tunik, mukena, dan outer dengan bahan yang adem dipakai seharian. Melayani pembelian satuan maupun grosir, ambil di toko atau kirim ke seluruh Indonesia.",
      category: "fashion",
      logoMediaId: logo.id,
      coverMediaId: cover.id,
      phone: "081234567890",
      whatsappNumber: "081234567890",
      email: null,
      addressLine: "Jl. Contoh Raya No. 12, Kel. Margahayu",
      city: "Kota Bekasi",
      province: "Jawa Barat",
      postalCode: "17113",
      socialLinks: { instagram: "https://instagram.com/contoh.zeeva" },
      openingHours: [1, 2, 3, 4, 5, 6].map((day) => ({ day, opens: "09:00", closes: day === 6 ? "15:00" : "20:00" })),
      serviceAreas: ["Kota Bekasi", "Kabupaten Bekasi", "Jakarta Timur"],
      timezone: "Asia/Jakarta",
    }),
    meta,
  );
  console.log("✓ profil bisnis");

  // Catalogue
  const categoryIds = new Map<string, string>();
  for (const [name, description] of Object.entries(CATEGORIES)) {
    const c = await createCategory(ctx, categoryInputSchema.parse({ name, description }), meta);
    categoryIds.set(name, c.id);
  }
  console.log(`✓ ${categoryIds.size} kategori`);

  const warehouse = await createWarehouse(
    ctx,
    warehouseInputSchema.parse({ code: "TOKO", name: "Toko Bekasi", addressLine: "Jl. Contoh Raya No. 12", city: "Kota Bekasi", isDefault: true }),
    meta,
  );
  console.log("✓ gudang");

  const variantIds = new Map<string, string>();
  for (const p of PRODUCTS) {
    const image = await uploadImage(ctx, await placeholder(p.name, p.colour));
    const created = await createProduct(
      ctx,
      productInputSchema.parse({
        type: "PHYSICAL",
        status: "PUBLISHED",
        name: p.name,
        summary: p.summary,
        description: p.description,
        categoryId: categoryIds.get(p.category),
        trackInventory: true,
        seoTitle: `${p.name} | ${ctx.tenantName}`.slice(0, 70),
        seoDescription: p.summary,
        variants: p.variants.map((v) => ({ title: p.variants.length > 1 ? v.title : "", sku: v.sku, price: v.price, compareAtPrice: v.compareAtPrice, weightGrams: v.weightGrams })),
        attributes: p.attributes.map(([name, value]) => ({ name, value })),
        images: [{ mediaId: image.id, alt: `${p.name} (foto contoh)` }],
      }),
      meta,
    );
    const detail = await getProduct(ctx, created.id);
    for (const v of detail.variants) {
      const demo = p.variants.find((d) => d.sku === v.sku);
      if (!demo) throw new Error(`Varian ${v.sku} tidak dikenali.`);
      variantIds.set(demo.sku, v.id);
      if (demo.stock > 0) {
        await adjustStock(ctx, { warehouseId: warehouse.id, variantId: v.id, quantity: demo.stock, reason: "Stok awal (data demo)" }, meta);
      }
    }
  }
  console.log(`✓ ${PRODUCTS.length} produk, ${variantIds.size} varian, stok awal`);

  // People
  for (const s of [
    { name: "Konveksi Contoh Tanah Abang", contactName: "Bu Rina", phone: "0811-0000-1111", address: "Jakarta Pusat", notes: "Gamis dan tunik" },
    { name: "Grosir Hijab Contoh Bandung", contactName: "Pak Dedi", phone: "0811-0000-2222", address: "Bandung", notes: "Pashmina, bergo, ciput" },
  ]) {
    await createSupplier(ctx, supplierInputSchema.parse(s), meta);
  }
  for (const c of [
    { name: "Ibu Hana (contoh)", phone: "081300000001", city: "Kota Bekasi", notes: "Pelanggan grosir hijab, biasanya order tiap awal bulan." },
    { name: "Dewi Lestari (contoh)", phone: "081300000002", city: "Jakarta Timur" },
    { name: "Annisa Rahma (contoh)", phone: "081300000003", email: "annisa@example.com", city: "Kabupaten Bekasi" },
  ]) {
    await createCustomer(ctx, customerInputSchema.parse(c), meta);
  }
  console.log("✓ 2 pemasok, 3 pelanggan");

  // Checkout
  await updateCommerceSettings(
    ctx,
    commerceSettingsSchema.parse({
      checkoutEnabled: true,
      whatsappEnabled: true,
      onlineProvider: null,
      whatsappHoldHours: 24,
      paymentWindowMinutes: 60,
      checkoutNote: "Pesanan dikonfirmasi lewat WhatsApp pada jam buka toko.",
    }),
    meta,
  );
  const pickup = await createShippingMethod(ctx, shippingMethodSchema.parse({ name: "Ambil di toko", kind: "PICKUP", fee: 0, description: "Jl. Contoh Raya No. 12, Bekasi", position: 0 }), meta);
  const local = await createShippingMethod(
    ctx,
    shippingMethodSchema.parse({ name: "Kurir toko (Bekasi)", kind: "DELIVERY", fee: 15_000, description: "Dikirim di hari yang sama untuk pesanan sebelum jam 14.00.", areas: ["kota bekasi", "kabupaten bekasi"], position: 1 }),
    meta,
  );
  const courier = await createShippingMethod(
    ctx,
    shippingMethodSchema.parse({ name: "Ekspedisi (JNE/J&T)", kind: "DELIVERY", fee: null, description: "Ongkir dihitung sesuai berat dan dikonfirmasi lewat WhatsApp.", position: 2 }),
    meta,
  );
  console.log("✓ checkout WhatsApp + 3 metode pengiriman");

  // Orders in different states
  async function order(lines: [string, number][], shippingMethodId: string, customer: { name: string; phone: string }, address: { line: string; city: string } | null, note?: string) {
    const cart = lines.map(([sku, quantity]) => {
      const variantId = variantIds.get(sku);
      if (!variantId) throw new Error(`SKU ${sku} tidak ada.`);
      return { variantId, quantity };
    });
    const quote = await quoteCart(ctx.tenantId, { lines: cart });
    const fee = quote.shippingOptions.find((o) => o.id === shippingMethodId)?.fee ?? 0;
    const placed = await placeOrder(
      ctx.tenantId,
      checkoutSchema.parse({ lines: cart, channel: "WHATSAPP", customer, shippingMethodId, address, note, expectedTotal: quote.subtotal + fee }),
    );
    return orderIdByNumber(ctx, placed.number);
  }

  const done = await order([["GMS-KAY-DUS-L", 1], ["PSH-CRT-HITA", 2]], pickup.id, { name: "Ibu Hana (contoh)", phone: "081300000001" }, null);
  await confirmOrder(ctx, done, meta);
  await markOrderPaid(ctx, done, meta);
  await completeOrder(ctx, done, meta);

  const shipped = await order(
    [["MKN-AIS-LILA", 1], ["CPT-RJT-HITA", 3]],
    local.id,
    { name: "Annisa Rahma (contoh)", phone: "081300000003" },
    { line: "Perum Contoh Indah Blok C2 No. 5", city: "Kabupaten Bekasi" },
  );
  await confirmOrder(ctx, shipped, meta);
  await markOrderPaid(ctx, shipped, meta);
  await shipOrder(ctx, shipped, { courier: "Kurir toko", trackingNumber: null }, meta);

  const awaiting = await order(
    [["GMS-ALS-NAVY", 1]],
    courier.id,
    { name: "Siti Aminah (contoh)", phone: "081300000004" },
    { line: "Jl. Contoh Melati No. 8", city: "Kota Surabaya" },
    "Mohon dibungkus rapi, untuk hadiah.",
  );
  await setShippingFee(ctx, awaiting, 22_000, meta);

  await order([["BRG-HMD-NAVY", 2]], pickup.id, { name: "Dewi Lestari (contoh)", phone: "081300000002" }, null);

  const cancelled = await order([["BLS-ZHR-MOCC", 1]], pickup.id, { name: "Rina Marlina (contoh)", phone: "081300000005" }, null);
  await cancelOrder(ctx, cancelled, { reason: "Pembeli membatalkan (data demo)", restock: true }, meta);
  console.log("✓ 5 pesanan WhatsApp (selesai, dikirim, menunggu konfirmasi ×2, dibatalkan)");

  // Website
  const site = await getWebsite(ctx);
  const about = await uploadImage(ctx, await placeholder("Koleksi Zeeva", "#a68a9c", 1200, 900));
  await saveWebsiteDraft(
    ctx,
    {
      templateKey: site.templateKey,
      templateVersion: site.templateVersion,
      content: {
        theme: { palette: "ungu", font: "serif" },
        pages: [
          {
            id: "beranda",
            kind: "home",
            title: "Beranda",
            seoTitle: `${ctx.tenantName} – Busana Muslimah di Bekasi`,
            seoDescription: "Gamis, hijab, tunik, mukena, dan cardigan dengan bahan adem. Ambil di toko Bekasi atau kirim ke seluruh Indonesia.",
            sections: [
              {
                id: "sampul",
                type: "hero",
                heading: "Busana muslimah yang nyaman dan anggun",
                subheading: "Gamis, hijab, dan mukena pilihan dengan bahan adem untuk aktivitas sehari-hari.",
                image: { mediaId: cover.id, alt: "Sampul toko (gambar contoh)" },
                action: "products",
                actionLabel: "Lihat koleksi",
              },
              { id: "kategori", type: "categories", heading: "Belanja per kategori" },
              { id: "produk", type: "products", heading: "Koleksi terbaru", source: "latest", limit: 8 },
              { id: "hijab", type: "products", heading: "Pilihan hijab", source: "category", categoryId: categoryIds.get("Hijab"), limit: 4 },
              {
                id: "tentang",
                type: "imageText",
                heading: `Tentang ${ctx.tenantName}`,
                text: "Kami memilih bahan yang adem dan nyaman dipakai seharian, dengan potongan yang longgar dan sopan. Setiap pesanan dicek ulang sebelum dikirim.",
                image: { mediaId: about.id, alt: "Koleksi toko (gambar contoh)" },
                imagePosition: "left",
              },
              {
                id: "tanya-jawab",
                type: "faq",
                heading: "Tanya jawab",
                items: [
                  { question: "Bagaimana cara memesan?", answer: "Masukkan produk ke keranjang lalu kirim pesanan lewat WhatsApp. Kami akan mengonfirmasi stok dan total pembayaran." },
                  { question: "Apakah bisa ambil di toko?", answer: "Bisa. Pilih \"Ambil di toko\" saat checkout, lalu datang pada jam buka." },
                  { question: "Berapa lama pengiriman?", answer: "Kurir toko untuk area Bekasi dikirim di hari yang sama. Ekspedisi luar kota 2–5 hari kerja." },
                ],
              },
              { id: "kontak", type: "contact", heading: "Kunjungi toko kami", showHours: true },
            ],
          },
        ],
      },
    },
    meta,
  );
  const published = await publishWebsite(ctx, meta);
  console.log(`✓ website diterbitkan (revisi #${published.number})`);
}

main()
  .then(() => console.log("Selesai."))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => disconnectDb());
