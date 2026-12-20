/**
 * Business category registry. `schemaType` is the most specific schema.org
 * LocalBusiness subtype that is honestly applicable; Phase 5 JSON-LD uses it
 * only when the business has a physical address. Isomorphic.
 */
export const BUSINESS_CATEGORIES = {
  food_beverage: { label: "Makanan & minuman", schemaType: "FoodEstablishment" },
  restaurant: { label: "Restoran / warung makan", schemaType: "Restaurant" },
  cafe: { label: "Kafe / kedai kopi", schemaType: "CafeOrCoffeeShop" },
  bakery: { label: "Toko roti & kue", schemaType: "Bakery" },
  catering: { label: "Katering", schemaType: "FoodEstablishment" },
  grocery: { label: "Toko kelontong / sembako", schemaType: "GroceryStore" },
  fashion: { label: "Pakaian & fesyen", schemaType: "ClothingStore" },
  beauty_store: { label: "Kosmetik & perawatan", schemaType: "HealthAndBeautyBusiness" },
  beauty_salon: { label: "Salon & kecantikan", schemaType: "BeautySalon" },
  florist: { label: "Toko bunga", schemaType: "Florist" },
  handicraft: { label: "Kerajinan tangan", schemaType: "Store" },
  furniture: { label: "Mebel & dekorasi", schemaType: "FurnitureStore" },
  electronics: { label: "Elektronik & gawai", schemaType: "ElectronicsStore" },
  hardware: { label: "Bangunan & perkakas", schemaType: "HardwareStore" },
  automotive: { label: "Bengkel & otomotif", schemaType: "AutoRepair" },
  pet: { label: "Hewan peliharaan", schemaType: "PetStore" },
  books_stationery: { label: "Buku & alat tulis", schemaType: "BookStore" },
  laundry: { label: "Laundry", schemaType: "DryCleaningOrLaundry" },
  health: { label: "Kesehatan & herbal", schemaType: "HealthAndBeautyBusiness" },
  education: { label: "Kursus & pendidikan", schemaType: "EducationalOrganization" },
  professional_service: { label: "Jasa profesional", schemaType: "ProfessionalService" },
  digital_product: { label: "Produk digital", schemaType: "Organization" },
  agriculture: { label: "Pertanian & perkebunan", schemaType: "LocalBusiness" },
  other: { label: "Lainnya", schemaType: "LocalBusiness" },
} as const;

export type BusinessCategory = keyof typeof BUSINESS_CATEGORIES;
export const BUSINESS_CATEGORY_CODES = Object.keys(BUSINESS_CATEGORIES) as [BusinessCategory, ...BusinessCategory[]];

export const INDONESIAN_TIMEZONES = {
  "Asia/Jakarta": "WIB (Jakarta)",
  "Asia/Makassar": "WITA (Makassar)",
  "Asia/Jayapura": "WIT (Jayapura)",
} as const;
export type IndonesianTimezone = keyof typeof INDONESIAN_TIMEZONES;

/** ISO weekday: 1 = Senin … 7 = Minggu. */
export const WEEKDAYS = [
  [1, "Senin"],
  [2, "Selasa"],
  [3, "Rabu"],
  [4, "Kamis"],
  [5, "Jumat"],
  [6, "Sabtu"],
  [7, "Minggu"],
] as const;

export const SOCIAL_PLATFORMS = {
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
  youtube: "YouTube",
  shopee: "Shopee",
  tokopedia: "Tokopedia",
  website: "Website lain",
} as const;
export type SocialPlatform = keyof typeof SOCIAL_PLATFORMS;
