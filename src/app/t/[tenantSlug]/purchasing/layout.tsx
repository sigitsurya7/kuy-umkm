import { Suspense } from "react";
import { PurchasingNav } from "./purchasing-nav";

export default function PurchasingLayout({ children }: LayoutProps<"/t/[tenantSlug]/purchasing">) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<div className="h-9 border-b" />}>
        <PurchasingNav />
      </Suspense>
      {children}
    </div>
  );
}
