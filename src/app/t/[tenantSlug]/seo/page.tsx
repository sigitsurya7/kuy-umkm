import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NoAccess, PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenant } from "@/server/http/page-auth";
import { getSeoChecklist, type Check, type CheckStatus } from "@/server/modules/seo/checklist.service";
import { can } from "@/server/modules/tenancy/tenant-context";
import { LlmsToggle } from "./llms-toggle";

export const metadata: Metadata = { title: "SEO & AI" };

type Props = PageProps<"/t/[tenantSlug]/seo">;

const GROUPS: Record<Check["group"], string> = {
  website: "Website",
  business: "Profil bisnis",
  products: "Produk",
  platform: "Otomatis oleh platform",
};

const GROUP_ORDER: Check["group"][] = ["website", "business", "products", "platform"];

const STATUS: Record<CheckStatus, { label: string; variant: "default" | "secondary" | "destructive" }> = {
  pass: { label: "Beres", variant: "secondary" },
  warn: { label: "Perlu dilengkapi", variant: "default" },
  fail: { label: "Penting", variant: "destructive" },
};

export default function SeoPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Seo params={params} />
    </Suspense>
  );
}

async function Seo({ params }: { params: Props["params"] }) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "seo.manage")) return <NoAccess title="SEO & AI" />;
  const list = await getSeoChecklist(ctx);
  const base = `/t/${ctx.tenantSlug}`;
  const groups = GROUP_ORDER.map((g) => ({ group: g, checks: list.checks.filter((c) => c.group === g) })).filter((g) => g.checks.length);

  return (
    <div className="space-y-6">
      <PageHeader
        title="SEO & AI"
        description="Daftar periksa berdasarkan data Anda yang sebenarnya. Tidak ada skor gabungan: setiap butir menjelaskan apa yang dicek dan cara memperbaikinya."
      />

      {groups.map(({ group, checks }) => (
        <Card key={group}>
          <CardHeader>
            <CardTitle>{GROUPS[group]}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {checks.map((c) => (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-medium">{c.title}</p>
                    <p className="text-sm text-muted-foreground">{c.detail}</p>
                    {c.items && (
                      <p className="text-xs text-muted-foreground">
                        {c.items.join(", ")}
                        {c.count !== undefined && ` dan ${c.count - c.items.length} lainnya`}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {c.fix && c.status !== "pass" && (
                      <Link href={`${base}${c.fix}`} className="text-sm font-medium text-primary hover:underline">
                        Perbaiki
                      </Link>
                    )}
                    <Badge variant={STATUS[c.status].variant}>{STATUS[c.status].label}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader>
          <CardTitle>Asisten AI (llms.txt)</CardTitle>
          <CardDescription>
            Ringkasan faktual bisnis Anda di /llms.txt untuk asisten AI dan mesin jawaban. Isinya hanya dari profil, halaman, dan produk yang sudah terbit.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <LlmsToggle tenantId={ctx.tenantId} enabled={list.llmsTxtEnabled} />
        </CardContent>
      </Card>

      {list.siteUrl && (
        <Card>
          <CardHeader>
            <CardTitle>File untuk mesin pencari</CardTitle>
            <CardDescription>Dibuat otomatis dari data yang terbit.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-sm">
              {["/sitemap.xml", "/robots.txt", "/llms.txt"].map((p) => (
                <li key={p}>
                  <a href={`${list.siteUrl}${p}`} target="_blank" rel="noopener" className="font-mono text-primary hover:underline">
                    {list.siteUrl}
                    {p}
                  </a>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
