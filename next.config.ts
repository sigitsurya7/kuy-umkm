import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
const https = (process.env.APP_ORIGIN ?? "").startsWith("https://");

/**
 * Content-Security-Policy without nonces (docs/security.md → Headers).
 * Nonces require rendering every page per request, which would disable the
 * cached storefront and Partial Prerendering. Instead the policy allows only
 * same-origin resources, so injected markup cannot load or send anything
 * elsewhere; inline scripts are still allowed because Next.js streams its
 * payload in inline <script> tags. XSS itself is prevented by React escaping
 * and by never rendering tenant-supplied HTML (website sections are data).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  // Checkout redirects to payment pages with window.location (navigation), not form posts.
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(https ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // HSTS only behind HTTPS. No includeSubDomains/preload: on a tenant's apex
  // custom domain that would force HTTPS onto their other, unrelated subdomains.
  ...(https ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // Metadata (canonical, robots, description) is always rendered into <head>
  // before streaming, for every user agent. Google ignores rel=canonical in
  // <body>, where streamed metadata would otherwise land. Storefront metadata
  // reads cached loaders, so the cost is small. See docs/seo-geo.md.
  htmlLimitedBots: /.*/,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
