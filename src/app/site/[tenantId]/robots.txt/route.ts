import { connection } from "next/server";
import { robotsTxt } from "@/server/modules/seo/seo";
import { getSite } from "../../cached";

export async function GET(_req: Request, { params }: RouteContext<"/site/[tenantId]/robots.txt">) {
  await connection(); // per-request: the tenant comes from the proxy rewrite, never prerendered
  const site = await getSite((await params).tenantId);
  return new Response(robotsTxt(site.origin, !!site.published), {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}
