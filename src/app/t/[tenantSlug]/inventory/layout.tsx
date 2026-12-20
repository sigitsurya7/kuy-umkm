import { Suspense } from "react";
import { InventoryNav } from "./inventory-nav";

export default function InventoryLayout({ children }: LayoutProps<"/t/[tenantSlug]/inventory">) {
  return (
    <div className="space-y-6">
      {/* Route params are request data under Cache Components. */}
      <Suspense fallback={<div className="h-9 border-b" />}>
        <InventoryNav />
      </Suspense>
      {children}
    </div>
  );
}
