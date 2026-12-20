/**
 * Public storefront URL structure. Single source for links, canonical URLs,
 * sitemaps, and the redirects written when a slug changes. Indonesian path
 * segments match the language of the sites. No trailing slashes.
 */
export const storefrontPaths = {
  home: () => "/",
  products: () => "/produk",
  product: (slug: string) => `/produk/${slug}`,
  category: (slug: string) => `/kategori/${slug}`,
  contact: () => "/kontak",
  /** Custom website pages live at the root; their slugs exclude RESERVED_PAGE_SLUGS. */
  page: (slug: string) => `/${slug}`,
};
