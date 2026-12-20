import type { Metadata } from "next";
import { Suspense } from "react";
import { NoAccess, PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageTenant } from "@/server/http/page-auth";
import { listCategories } from "@/server/modules/catalog/category.service";
import { can } from "@/server/modules/tenancy/tenant-context";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "Tambah produk" };

export default function NewProductPage({ params }: PageProps<"/t/[tenantSlug]/products/new">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <NewProduct params={params} />
    </Suspense>
  );
}

async function NewProduct({ params }: { params: PageProps<"/t/[tenantSlug]/products/new">["params"] }) {
  const { ctx } = await requirePageTenant((await params).tenantSlug);
  if (!can(ctx, "products.create")) return <NoAccess title="Tambah produk" />;
  const categories = await listCategories(ctx);
  return (
    <div className="space-y-6">
      <PageHeader title="Tambah produk" />
      <ProductForm tenantId={ctx.tenantId} tenantSlug={ctx.tenantSlug} product={null} categories={categories} canDelete={false} />
    </div>
  );
}
