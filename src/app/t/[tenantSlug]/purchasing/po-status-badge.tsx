import type { PurchaseOrderStatus } from "@/generated/prisma/client";
import { Badge } from "@/components/ui/badge";
import { PO_STATUS_LABEL } from "@/server/modules/inventory/labels";

const VARIANT: Record<PurchaseOrderStatus, "secondary" | "info" | "warning" | "success" | "outline"> = {
  DRAFT: "secondary",
  ORDERED: "info",
  PARTIALLY_RECEIVED: "warning",
  RECEIVED: "success",
  CANCELLED: "outline",
};

export function PoStatusBadge({ status }: { status: PurchaseOrderStatus }) {
  return <Badge variant={VARIANT[status]}>{PO_STATUS_LABEL[status]}</Badge>;
}
