import type { Metadata } from "next";
import { Suspense } from "react";
import { NoAccess, PageHeader } from "@/components/app/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import { loadOr404, requirePageTenant } from "@/server/http/page-auth";
import { listCategories } from "@/server/modules/catalog/category.service";
import { getProduct } from "@/server/modules/catalog/product.service";
import { can } from "@/server/modules/tenancy/tenant-context";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "Ubah produk" };

type Props = PageProps<"/t/[tenantSlug]/products/[productId]">;

export default function EditProductPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <EditProduct params={params} />
    </Suspense>
  );
}

async function EditProduct({ params }: { params: Props["params"] }) {
  const { tenantSlug, productId } = await params;
  const { ctx } = await requirePageTenant(tenantSlug);
  if (!can(ctx, "products.update")) return <NoAccess title="Ubah produk" />;
  const [product, categories] = await Promise.all([loadOr404(productId, (id) => getProduct(ctx, id)), listCategories(ctx)]);
  return (
    <div className="space-y-6">
      <PageHeader title={product.name} description={`Terakhir diubah ${formatDateTime(product.updatedAt)}`} />
      <ProductForm
        tenantId={ctx.tenantId}
        tenantSlug={ctx.tenantSlug}
        product={product}
        categories={categories}
        canDelete={can(ctx, "products.delete")}
      />
    </div>
  );
}
