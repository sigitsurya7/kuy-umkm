import type { OrderStatus } from "@/generated/prisma/client";
import { Badge } from "@/components/ui/badge";
import { ORDER_STATUS_LABEL } from "@/server/modules/commerce/labels";

const VARIANT: Record<OrderStatus, "default" | "secondary" | "outline" | "destructive"> = {
  PENDING: "default",
  CONFIRMED: "secondary",
  SHIPPED: "secondary",
  COMPLETED: "outline",
  CANCELLED: "outline",
  EXPIRED: "outline",
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return <Badge variant={VARIANT[status]}>{ORDER_STATUS_LABEL[status]}</Badge>;
}
