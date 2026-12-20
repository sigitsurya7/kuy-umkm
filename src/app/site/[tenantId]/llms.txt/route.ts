import { connection } from "next/server";
import { llmsTxt } from "@/server/modules/seo/seo";
import { getPublishedProductCount, getSite } from "../../cached";

/** llms.txt: factual summary from published data. Off when unpublished or disabled in SEO settings. */
export async function GET(_req: Request, { params }: RouteContext<"/site/[tenantId]/llms.txt">) {
  await connection(); // per-request: the tenant comes from the proxy rewrite, never prerendered
  const tenantId = (await params).tenantId;
  const site = await getSite(tenantId);
  if (!site.published?.llmsTxtEnabled) return new Response("Not Found", { status: 404 });
  const body = llmsTxt({
    origin: site.origin,
    business: site.business,
    pages: site.nav.map((n) => ({ title: n.label, path: n.path })),
    categories: site.categories.filter((c) => c.productCount > 0),
    productCount: await getPublishedProductCount(tenantId),
  });
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" } });
}
