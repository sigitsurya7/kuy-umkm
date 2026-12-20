import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { withTenant, type TenantTx } from "@/server/db/tenant-tx";
import { AppError, notFound } from "@/server/errors";
import { recordAudit, type RequestMeta } from "@/server/modules/audit/audit.service";
import { env } from "@/server/config/env";
import { assertTenantMedia, mediaUrl } from "@/server/modules/media/media.service";
import { storefrontOrigin } from "@/server/modules/seo/seo";
import { authorize, type TenantContext } from "@/server/modules/tenancy/tenant-context";
import { sectionCategoryIds, sectionMediaIds } from "./sections";
import {
  findRelease,
  latestReleases,
  parseContent,
  starterContent,
  upgradeFor,
  type TemplateRelease,
  type WebsiteContent,
} from "./templates";

export type WebsiteDraftInput = { templateKey: string; templateVersion: string; content: unknown };

export type WebsiteView = {
  templateKey: string;
  templateVersion: string;
  templateName: string;
  content: WebsiteContent;
  draftUpdatedAt: Date;
  published: { number: number; publishedAt: Date; templateVersion: string } | null;
  hasUnpublishedChanges: boolean;
  upgrade: { version: string; changes: string } | null;
  llmsTxtEnabled: boolean;
};

const DEFAULT_TEMPLATE = "sederhana";

function requireRelease(key: string, version: string): TemplateRelease {
  const release = findRelease(key, version);
  if (!release) throw new AppError("VALIDATION_FAILED", "Template tidak dikenal.", { field: "templateVersion" });
  return release;
}

/** Stored JSON is re-validated on read; content that no longer parses is a server bug, not user error. */
function readContent(key: string, version: string, raw: unknown): WebsiteContent {
  const parsed = parseContent(requireRelease(key, version), raw);
  if (!parsed.success) throw new Error(`Stored website content is invalid for ${key}@${version}`);
  return parsed.data;
}

/** Creates the website row with starter content the first time it is needed. */
async function ensureWebsite(tx: TenantTx, tenantId: string) {
  const existing = await tx.website.findUnique({ where: { tenantId }, include: { publishedRevision: true } });
  if (existing) return existing;
  const release = latestReleases().find((r) => r.key === DEFAULT_TEMPLATE);
  if (!release) throw new Error("Default template release missing");
  const profile = await tx.businessProfile.findUniqueOrThrow({ where: { tenantId }, select: { name: true, tagline: true } });
  await tx.website.createMany({
    data: [{ tenantId, templateKey: release.key, templateVersion: release.version, draft: starterContent(release, profile) }],
    skipDuplicates: true, // a concurrent first request may have created it
  });
  return tx.website.findUniqueOrThrow({ where: { tenantId }, include: { publishedRevision: true } });
}

export async function getWebsite(ctx: TenantContext): Promise<WebsiteView> {
  authorize(ctx, "website.update");
  return withTenant(ctx.tenantId, async (tx) => {
    const w = await ensureWebsite(tx, ctx.tenantId);
    const release = requireRelease(w.templateKey, w.templateVersion);
    const upgrade = upgradeFor(w.templateKey, w.templateVersion);
    const rev = w.publishedRevision;
    return {
      templateKey: w.templateKey,
      templateVersion: w.templateVersion,
      templateName: release.name,
      content: readContent(w.templateKey, w.templateVersion, w.draft),
      draftUpdatedAt: w.draftUpdatedAt,
      published: rev ? { number: rev.number, publishedAt: rev.createdAt, templateVersion: rev.templateVersion } : null,
      hasUnpublishedChanges: !rev || w.draftUpdatedAt > rev.createdAt,
      upgrade: upgrade ? { version: upgrade.version, changes: upgrade.changes } : null,
      llmsTxtEnabled: w.llmsTxtEnabled,
    };
  });
}

/** Checks references that the schema cannot: media and categories must belong to this tenant. */
async function assertReferences(tx: TenantTx, tenantId: string, content: WebsiteContent) {
  const sections = content.pages.flatMap((p) => p.sections);
  await assertTenantMedia(tx, tenantId, [...new Set(sections.flatMap(sectionMediaIds))]);
  const categoryIds = [...new Set(sections.flatMap(sectionCategoryIds))];
  if (categoryIds.length) {
    const found = await tx.productCategory.count({ where: { tenantId, id: { in: categoryIds } } });
    if (found !== categoryIds.length) throw new AppError("VALIDATION_FAILED", "Kategori pada bagian Daftar produk tidak ditemukan.");
  }
}

function validationError(issues: { path: PropertyKey[]; message: string }[]): AppError {
  return new AppError("VALIDATION_FAILED", issues[0]?.message ?? "Isi website tidak valid.", {
    issues: issues.slice(0, 20).map((i) => ({ path: i.path.map(String).join("."), message: i.message })),
  });
}

export async function saveWebsiteDraft(ctx: TenantContext, input: WebsiteDraftInput, meta: RequestMeta) {
  authorize(ctx, "website.update");
  const release = requireRelease(input.templateKey, input.templateVersion);
  const parsed = parseContent(release, input.content);
  if (!parsed.success) throw validationError(parsed.error.issues);
  const content = parsed.data;

  await withTenant(ctx.tenantId, async (tx) => {
    await ensureWebsite(tx, ctx.tenantId);
    await assertReferences(tx, ctx.tenantId, content);
    await tx.website.update({
      where: { tenantId: ctx.tenantId },
      data: { templateKey: release.key, templateVersion: release.version, draft: content, draftUpdatedAt: new Date() },
    });
    await recordAudit(tx, audit(ctx, "website.draft_saved", { template: `${release.key}@${release.version}` }, meta));
  });
}

/**
 * Publishing snapshots the draft into a new immutable revision and points the
 * website at it. The row lock serializes concurrent publishes so revision
 * numbers stay gap-free and ordered.
 */
export async function publishWebsite(ctx: TenantContext, meta: RequestMeta): Promise<{ number: number }> {
  authorize(ctx, "website.publish");
  return withTenant(ctx.tenantId, async (tx) => {
    await ensureWebsite(tx, ctx.tenantId);
    await tx.$queryRaw`SELECT tenant_id FROM websites WHERE tenant_id = ${ctx.tenantId}::uuid FOR UPDATE`;
    const w = await tx.website.findUniqueOrThrow({ where: { tenantId: ctx.tenantId } });
    const content = readContent(w.templateKey, w.templateVersion, w.draft);
    // References may have been deleted since the draft was saved.
    await assertReferences(tx, ctx.tenantId, content);

    const last = await tx.websiteRevision.aggregate({ where: { tenantId: ctx.tenantId }, _max: { number: true } });
    const number = (last._max.number ?? 0) + 1;
    const revision = await tx.websiteRevision.create({
      data: {
        tenantId: ctx.tenantId,
        number,
        templateKey: w.templateKey,
        templateVersion: w.templateVersion,
        content,
        publishedByUserId: ctx.userId,
      },
    });
    await tx.website.update({
      where: { tenantId: ctx.tenantId },
      data: {
        publishedRevisionId: revision.id,
        publishedPageSlugs: content.pages.flatMap((p) => (p.kind === "custom" ? [p.slug] : [])),
        // Keeps "unpublished changes" false right after publishing.
        draftUpdatedAt: revision.createdAt,
      },
    });
    await recordAudit(tx, audit(ctx, "website.published", { revision: number }, meta));
    return { number };
  });
}

export async function listWebsiteRevisions(ctx: TenantContext) {
  authorize(ctx, "website.update");
  return withTenant(ctx.tenantId, async (tx) => {
    const website = await tx.website.findUnique({ where: { tenantId: ctx.tenantId }, select: { publishedRevisionId: true } });
    const rows = await tx.websiteRevision.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: { number: "desc" },
      take: 50,
      select: { id: true, number: true, templateKey: true, templateVersion: true, createdAt: true, publishedByUserId: true },
    });
    const userIds = [...new Set(rows.map((r) => r.publishedByUserId).filter((x): x is string => !!x))];
    const users = await tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
    const names = new Map(users.map((u) => [u.id, u.name]));
    return rows.map((r) => ({
      id: r.id,
      number: r.number,
      template: `${findRelease(r.templateKey, r.templateVersion)?.name ?? r.templateKey} ${r.templateVersion}`,
      publishedAt: r.createdAt,
      publishedBy: r.publishedByUserId ? (names.get(r.publishedByUserId) ?? null) : null,
      isLive: r.id === website?.publishedRevisionId,
    }));
  });
}

/** Copies a past revision into the draft (nothing goes live until published). */
export async function restoreRevisionToDraft(ctx: TenantContext, revisionId: string, meta: RequestMeta) {
  authorize(ctx, "website.update");
  await withTenant(ctx.tenantId, async (tx) => {
    const rev = await tx.websiteRevision.findFirst({ where: { id: revisionId, tenantId: ctx.tenantId } });
    if (!rev) throw notFound("Versi website");
    const content = readContent(rev.templateKey, rev.templateVersion, rev.content);
    await tx.website.update({
      where: { tenantId: ctx.tenantId },
      data: { templateKey: rev.templateKey, templateVersion: rev.templateVersion, draft: content, draftUpdatedAt: new Date() },
    });
    await recordAudit(tx, audit(ctx, "website.revision_restored", { revision: rev.number }, meta));
  });
}

export async function updateWebsiteSettings(ctx: TenantContext, input: { llmsTxtEnabled: boolean }, meta: RequestMeta) {
  authorize(ctx, "seo.manage");
  await withTenant(ctx.tenantId, async (tx) => {
    await ensureWebsite(tx, ctx.tenantId);
    await tx.website.update({ where: { tenantId: ctx.tenantId }, data: { llmsTxtEnabled: input.llmsTxtEnabled } });
    await recordAudit(tx, audit(ctx, "website.settings_updated", { llmsTxtEnabled: input.llmsTxtEnabled }, meta));
  });
}

/** Published content for rendering, with the release it was published with. */
export async function loadPublishedWebsite(tx: TenantTx, tenantId: string) {
  const w = await tx.website.findUnique({ where: { tenantId }, include: { publishedRevision: true } });
  if (!w?.publishedRevision) return null;
  const rev = w.publishedRevision;
  const release = findRelease(rev.templateKey, rev.templateVersion);
  if (!release) throw new Error(`Published revision uses unknown release ${rev.templateKey}@${rev.templateVersion}`);
  return {
    release,
    content: readContent(rev.templateKey, rev.templateVersion, rev.content),
    revisionNumber: rev.number,
    publishedAt: rev.createdAt,
    llmsTxtEnabled: w.llmsTxtEnabled,
  };
}

function audit(ctx: TenantContext, action: string, metadata: Prisma.InputJsonObject, meta: RequestMeta) {
  return { tenantId: ctx.tenantId, actorType: "USER" as const, actorUserId: ctx.userId, action, entityType: "website", entityId: ctx.tenantId, metadata, meta };
}

export type WebsiteEditorContext = {
  categories: { id: string; name: string }[];
  /** URLs for images referenced by the draft, keyed by media id. */
  media: Record<string, string>;
  /** Public address of the storefront (primary domain), if it has one. */
  siteUrl: string | null;
};

/** Reference data the dashboard editor needs; readable with website.update alone. */
export async function getWebsiteEditorContext(ctx: TenantContext, content: WebsiteContent): Promise<WebsiteEditorContext> {
  authorize(ctx, "website.update");
  const ids = [...new Set(content.pages.flatMap((p) => p.sections.flatMap(sectionMediaIds)))];
  return withTenant(ctx.tenantId, async (tx) => {
    const categories = await tx.productCategory.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true } });
    const media = ids.length
      ? await tx.mediaAsset.findMany({ where: { tenantId: ctx.tenantId, id: { in: ids } }, select: { id: true, objectKey: true } })
      : [];
    const domain = await tx.tenantDomain.findFirst({ where: { tenantId: ctx.tenantId, isPrimary: true, status: "ACTIVE" }, select: { hostname: true } });
    const e = env();
    return {
      categories,
      media: Object.fromEntries(media.map((m) => [m.id, mediaUrl(m.objectKey)])),
      siteUrl: domain ? storefrontOrigin(domain.hostname, e.STOREFRONT_PROTOCOL, e.STOREFRONT_PORT) : null,
    };
  });
}
