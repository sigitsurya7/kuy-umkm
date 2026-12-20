import { NextResponse, type NextRequest } from "next/server";
import { NOT_FOUND_HEADER, NOT_FOUND_PATH, routeStorefrontRequest } from "@/server/modules/storefront/router";
import { classifyHost } from "@/server/modules/tenancy/hostname";

/**
 * Host-based routing (docs/architecture.md → Request routing).
 *
 *   PLATFORM_APP_HOST          → dashboard + API (this app's normal routes)
 *   <slug>.PLATFORM_ROOT_DOMAIN → storefront, rewritten to /site/<tenantId>/…
 *   any other syntactically valid host → storefront candidate, same rewrite
 *   malformed / apex / reserved → rejected here
 *
 * For storefront hosts the proxy reads the database (routeStorefrontRequest):
 * only ACTIVE domains of ACTIVE tenants resolve, and the final HTTP status —
 * 200, 301 or 404 — is decided here, before streaming starts. There is never
 * a fallback tenant.
 */
export async function proxy(req: NextRequest) {
  const appHost = process.env.PLATFORM_APP_HOST ?? "";
  const rootDomain = process.env.PLATFORM_ROOT_DOMAIN ?? "";
  const host = classifyHost(req.headers.get("host"), { appHost, rootDomain });
  const { pathname, search } = req.nextUrl;

  switch (host.kind) {
    case "app": {
      // Internal storefront routes are never reachable on the app host.
      if (pathname === "/site" || pathname.startsWith("/site/")) {
        return new NextResponse("Not Found", { status: 404 });
      }
      // Lets server components build `?next=` redirects without guessing the URL.
      const headers = new Headers(req.headers);
      headers.set("x-request-path", pathname + search);
      return NextResponse.next({ request: { headers } });
    }
    case "platform-subdomain":
    case "custom": {
      // Uploaded images are served on every host from the same route.
      if (pathname.startsWith("/media/")) return NextResponse.next();
      const route = await routeStorefrontRequest(req.headers.get("host"), pathname, search);
      // The not-found marker is only ever set here, never taken from the client.
      const headers = new Headers(req.headers);
      headers.delete(NOT_FOUND_HEADER);
      switch (route.kind) {
        case "redirect":
          return NextResponse.redirect(new URL(route.location, req.nextUrl), 301);
        case "not-found":
          if (!route.tenantId) return new NextResponse("Not Found", { status: 404 });
          headers.set(NOT_FOUND_HEADER, "1");
          return NextResponse.rewrite(internalUrl(req, route.tenantId, NOT_FOUND_PATH), { status: 404, request: { headers } });
        case "rewrite":
          return NextResponse.rewrite(internalUrl(req, route.tenantId, route.path), { request: { headers } });
      }
    }
    case "invalid": {
      // The bare platform domain has no storefront; send people to the app.
      const origin = process.env.APP_ORIGIN;
      if (origin && rootDomain && req.headers.get("host")?.split(":")[0].toLowerCase() === rootDomain) {
        return NextResponse.redirect(new URL("/", origin), 308);
      }
      return new NextResponse("Not Found", { status: 404 });
    }
  }
}

function internalUrl(req: NextRequest, tenantId: string, path: string) {
  const url = req.nextUrl.clone();
  url.pathname = `/site/${tenantId}${path === "/" ? "" : path}`;
  return url;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
