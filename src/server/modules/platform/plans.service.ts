import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { systemDb } from "@/server/db/clients";
import { AppError, conflict, notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { DEFAULT_PLAN_CODE, entitlementsSchema, type Entitlements } from "@/server/modules/subscription/entitlements";
import { adminAudit, authorizeAdmin, type AdminContext } from "./admin-context";
import type { CreatePlanInput, UpdatePlanInput } from "./schemas";

export type PlanView = {
  id: string;
  code: string;
  name: string;
  priceMonthly: number;
  isActive: boolean;
  isDefault: boolean;
  /** null when the stored JSON no longer matches the schema (shown as an error, never guessed). */
  entitlements: Entitlements | null;
  tenantCount: number;
};

export async function listPlans(admin: AdminContext): Promise<PlanView[]> {
  authorizeAdmin(admin, "view");
  const plans = await systemDb().plan.findMany({
    orderBy: [{ priceMonthly: "asc" }, { code: "asc" }],
    select: { id: true, code: true, name: true, priceMonthly: true, isActive: true, entitlements: true, _count: { select: { subscriptions: true } } },
  });
  return plans.map((p) => {
    const e = entitlementsSchema.safeParse(p.entitlements);
    return {
      id: p.id,
      code: p.code,
      name: p.name,
      priceMonthly: p.priceMonthly,
      isActive: p.isActive,
      isDefault: p.code === DEFAULT_PLAN_CODE,
      entitlements: e.success ? e.data : null,
      tenantCount: p._count.subscriptions,
    };
  });
}

/**
 * Prices are informational: there is no billing integration, so a plan's
 * price is shown to admins but nothing is charged (docs/implementation-status.md).
 */
export async function createPlan(admin: AdminContext, input: CreatePlanInput, meta: RequestMeta) {
  authorizeAdmin(admin, "manage");
  try {
    return await systemDb().$transaction(async (tx) => {
      const plan = await tx.plan.create({ data: { ...input, entitlements: input.entitlements } });
      await recordAudit(tx, adminAudit(admin, "plan.created", { entityType: "plan", entityId: plan.id }, { code: plan.code, ...input.entitlements }, meta));
      return { id: plan.id };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw conflict("Kode paket sudah dipakai.", { field: "code" });
    throw error;
  }
}

/** Entitlement changes apply to every tenant on the plan from their next request. */
export async function updatePlan(admin: AdminContext, planId: string, input: UpdatePlanInput, meta: RequestMeta) {
  authorizeAdmin(admin, "manage");
  await systemDb().$transaction(async (tx) => {
    const plan = await tx.plan.findUnique({ where: { id: planId }, select: { code: true, entitlements: true, isActive: true } });
    if (!plan) throw notFound("Paket");
    // New businesses are placed on the default plan; it must stay available.
    if (plan.code === DEFAULT_PLAN_CODE && !input.isActive) {
      throw new AppError("CONFLICT", "Paket default dipakai untuk bisnis baru dan tidak dapat dinonaktifkan.", { field: "isActive" });
    }
    await tx.plan.update({ where: { id: planId }, data: input });
    await recordAudit(
      tx,
      adminAudit(admin, "plan.updated", { entityType: "plan", entityId: planId }, { code: plan.code, before: plan.entitlements as Prisma.InputJsonValue, after: input.entitlements, isActive: input.isActive }, meta),
    );
  });
}
