"use client";

import { useParams } from "next/navigation";
import { SubNav } from "@/components/app/sub-nav";

export function InventoryNav() {
  const { tenantSlug } = useParams<{ tenantSlug: string }>();
  const base = `/t/${tenantSlug}/inventory`;
  return (
    <SubNav
      label="Menu stok"
      tabs={[
        { href: base, label: "Stok" },
        { href: `${base}/movements`, label: "Riwayat" },
        { href: `${base}/transfers`, label: "Transfer" },
        { href: `${base}/counts`, label: "Stok opname" },
      ]}
    />
  );
}
