"use client";

import { useParams } from "next/navigation";
import { SubNav } from "@/components/app/sub-nav";

export function PurchasingNav() {
  const { tenantSlug } = useParams<{ tenantSlug: string }>();
  const base = `/t/${tenantSlug}/purchasing`;
  return (
    <SubNav
      label="Menu pembelian"
      tabs={[
        { href: base, label: "Pesanan pembelian" },
        { href: `${base}/suppliers`, label: "Pemasok" },
      ]}
    />
  );
}
