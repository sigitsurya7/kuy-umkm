import { randomUUID } from "node:crypto";
import { register } from "@/server/modules/identity/auth.service";
import { createTenant } from "@/server/modules/tenancy/tenant.service";
import { resolveTenantContext, type TenantContext } from "@/server/modules/tenancy/tenant-context";

const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };

export const uniq = () => randomUUID().slice(0, 8);

export async function createUser(name = "Pengguna Uji") {
  const { user, tokens } = await register(
    { name, email: `user-${uniq()}@example.test`, password: "kata-sandi-yang-kuat" },
    meta,
  );
  return { ...user, tokens };
}

/** A registered owner with a fresh tenant, returned with the owner's resolved context. */
export async function createTenantWithOwner(label = "toko") {
  const owner = await createUser(`Pemilik ${label}`);
  const slug = `${label}-${uniq()}`;
  const tenant = await createTenant(owner.id, { businessName: `Bisnis ${label}`, slug }, meta);
  const ctx = await resolveTenantContext(owner.id, { id: tenant.id });
  return { owner, tenant, ctx };
}

export async function contextFor(userId: string, tenantId: string): Promise<TenantContext> {
  return resolveTenantContext(userId, { id: tenantId });
}

export { meta };
