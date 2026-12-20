import { connection } from "next/server";
import { sitemapXml } from "@/server/modules/seo/seo";
import { getSitemapEntries, getSite } from "../../cached";

/** Only published, indexable URLs (see loadSitemapEntries). No sitemap before the first publish. */
export async function GET(_req: Request, { params }: RouteContext<"/site/[tenantId]/sitemap.xml">) {
  await connection(); // per-request: the tenant comes from the proxy rewrite, never prerendered
  const tenantId = (await params).tenantId;
  const site = await getSite(tenantId);
  if (!site.published) return new Response("Not Found", { status: 404 });
  return new Response(sitemapXml(site.origin, await getSitemapEntries(tenantId)), {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}
