import { AlertTriangle, CheckCircle2, Info, OctagonAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const TONES: Record<"info" | "warning" | "success" | "danger", { box: string; icon: LucideIcon }> = {
  info: { box: "border-info/20 bg-info-soft text-info", icon: Info },
  warning: { box: "border-warning/25 bg-warning-soft text-warning", icon: AlertTriangle },
  success: { box: "border-success/20 bg-success-soft text-success", icon: CheckCircle2 },
  danger: { box: "border-destructive/20 bg-destructive-soft text-destructive", icon: OctagonAlert },
};

/**
 * Inline message about the page's state (callout). Tone carries meaning with
 * an icon as well as colour; body text stays in the foreground colour.
 */
export function Notice({ tone = "info", title, children, className, role }: { tone?: keyof typeof TONES; title?: ReactNode; children?: ReactNode; className?: string; role?: "status" | "alert" }) {
  const { box, icon: Icon } = TONES[tone];
  return (
    <div role={role} className={cn("flex gap-3 rounded-xl border px-4 py-3 text-sm", box, className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 text-foreground">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? "mt-0.5 text-foreground/80" : undefined}>{children}</div>}
      </div>
    </div>
  );
}
