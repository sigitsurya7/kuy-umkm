import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { disconnectDb } from "@/server/db/clients";
import { withTenant } from "@/server/db/tenant-tx";
import { AppError } from "@/server/errors";
import { addMember } from "@/server/modules/tenancy/member.service";
import {
  getWebsite,
  listWebsiteRevisions,
  loadPublishedWebsite,
  publishWebsite,
  restoreRevisionToDraft,
  saveWebsiteDraft,
  updateWebsiteSettings,
} from "@/server/modules/website/website.service";
import { findRelease, listReleases, migrateContent, type WebsiteContent } from "@/server/modules/website/templates";
import { contextFor, createTenantWithOwner, createUser, meta } from "./support/fixtures";

type Tenant = Awaited<ReturnType<typeof createTenantWithOwner>>;

async function expectAppError(promise: Promise<unknown>, code: AppError["code"]) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

const content = (overrides: Partial<WebsiteContent> = {}): WebsiteContent => ({
  theme: { palette: "hijau", font: "sans" },
  pages: [
    {
      id: "beranda",
      kind: "home",
      title: "Beranda",
      seoTitle: "",
      seoDescription: "",
      sections: [{ id: "hero", type: "hero", heading: "Selamat datang", subheading: "", image: null, action: "products", actionLabel: "" }],
    },
  ],
  ...overrides,
});

describe("template releases (test #8)", () => {
  it("are immutable: the registered contract of every release is fixed", () => {
    // Changing a shipped release must fail this test; ship a new version instead.
    expect(listReleases().map((r) => `${r.key}@${r.version}: ${r.sections.join(",")} | ${r.defaultTheme.palette}/${r.defaultTheme.font}`)).toEqual([
      "sederhana@1.0.0: hero,text,products,categories,faq,contact | hijau/sans",
      "sederhana@1.1.0: hero,text,products,categories,faq,contact,imageText | hijau/sans",
      "hangat@1.0.0: hero,text,products,categories,faq,contact,imageText | cokelat/serif",
    ]);
    expect(Object.isFrozen(listReleases())).toBe(true);
    expect(Object.isFrozen(findRelease("sederhana", "1.0.0"))).toBe(true);
  });

  it("refuses to migrate content to a release lacking a used section", () => {
    const withImageText = content({
      pages: [
        {
          ...content().pages[0],
          sections: [{ id: "it", type: "imageText", heading: "A", text: "B", image: { mediaId: "0198a000-0000-7000-8000-000000000000", alt: "x" }, imagePosition: "left" }],
        },
      ],
    });
    const target = findRelease("sederhana", "1.0.0");
    expect(target).not.toBeNull();
    if (target) expect(migrateContent(withImageText, target)).toEqual({ ok: false, unsupported: ["imageText"] });
  });
});

describe("website engine", () => {
  let t: Tenant;
  let other: Tenant;

  beforeAll(async () => {
    t = await createTenantWithOwner("situs");
    other = await createTenantWithOwner("situs-lain");
  });
  afterAll(disconnectDb);

  it("starts with an unpublished draft built only from the business name", async () => {
    const w = await getWebsite(t.ctx);
    expect(w.published).toBeNull();
    expect(w.hasUnpublishedChanges).toBe(true);
    expect(`${w.templateKey}@${w.templateVersion}`).toBe("sederhana@1.1.0");
    const hero = w.content.pages[0].sections.find((s) => s.type === "hero");
    expect(hero && hero.type === "hero" ? hero.heading : null).toBe(t.ctx.tenantName);
    expect(await withTenant(t.tenant.id, (tx) => loadPublishedWebsite(tx, t.tenant.id))).toBeNull();
  });

  it("validates drafts against the chosen release", async () => {
    // reserved slug
    const reserved = content({ pages: [...content().pages, { id: "p", kind: "custom", slug: "produk", showInNav: true, title: "X", seoTitle: "", seoDescription: "", sections: [] }] });
    await expectAppError(saveWebsiteDraft(t.ctx, { templateKey: "sederhana", templateVersion: "1.1.0", content: reserved }, meta), "VALIDATION_FAILED");
    // section type the release does not have
    const imageText = content({
      pages: [{ ...content().pages[0], sections: [{ id: "it", type: "imageText", heading: "A", text: "B", image: { mediaId: "0198a000-0000-7000-8000-000000000000", alt: "x" }, imagePosition: "left" }] }],
    });
    await expectAppError(saveWebsiteDraft(t.ctx, { templateKey: "sederhana", templateVersion: "1.0.0", content: imageText }, meta), "VALIDATION_FAILED");
    // valid release, but the media id is not this tenant's
    await expectAppError(saveWebsiteDraft(t.ctx, { templateKey: "sederhana", templateVersion: "1.1.0", content: imageText }, meta), "VALIDATION_FAILED");
    // unknown release
    await expectAppError(saveWebsiteDraft(t.ctx, { templateKey: "sederhana", templateVersion: "9.0.0", content: content() }, meta), "VALIDATION_FAILED");
    // home page must come first
    const noHome = content({ pages: [{ id: "p", kind: "custom", slug: "tentang", showInNav: true, title: "X", seoTitle: "", seoDescription: "", sections: [] }] });
    await expectAppError(saveWebsiteDraft(t.ctx, { templateKey: "sederhana", templateVersion: "1.1.0", content: noHome }, meta), "VALIDATION_FAILED");
  });

  it("pins published revisions to their release; later publishes never change them (test #8)", async () => {
    await saveWebsiteDraft(t.ctx, { templateKey: "sederhana", templateVersion: "1.0.0", content: content() }, meta);
    const first = await publishWebsite(t.ctx, meta);
    const live1 = await withTenant(t.tenant.id, (tx) => loadPublishedWebsite(tx, t.tenant.id));
    expect(live1?.release.version).toBe("1.0.0");

    const changed = content({ theme: { palette: "biru", font: "serif" } });
    await saveWebsiteDraft(t.ctx, { templateKey: "sederhana", templateVersion: "1.1.0", content: changed }, meta);
    // Saving a draft does not change what is live.
    const stillLive = await withTenant(t.tenant.id, (tx) => loadPublishedWebsite(tx, t.tenant.id));
    expect(stillLive?.revisionNumber).toBe(first.number);
    expect(stillLive?.content.theme.palette).toBe("hijau");

    const second = await publishWebsite(t.ctx, meta);
    expect(second.number).toBe(first.number + 1);
    const revs = await withTenant(t.tenant.id, (tx) => tx.websiteRevision.findMany({ where: { tenantId: t.tenant.id }, orderBy: { number: "asc" } }));
    expect(revs.map((r) => `${r.number}:${r.templateVersion}`)).toEqual([`${first.number}:1.0.0`, `${second.number}:1.1.0`]);
    expect(JSON.stringify(revs[0].content)).toContain("\"palette\":\"hijau\"");

    const w = await getWebsite(t.ctx);
    expect(w.hasUnpublishedChanges).toBe(false);
    expect(w.published?.number).toBe(second.number);
  });

  it("keeps revisions append-only at the database level", async () => {
    await expect(
      withTenant(t.tenant.id, (tx) => tx.$executeRaw`UPDATE website_revisions SET content = '{}'::jsonb WHERE tenant_id = ${t.tenant.id}::uuid`),
    ).rejects.toThrow();
    await expect(withTenant(t.tenant.id, (tx) => tx.$executeRaw`DELETE FROM website_revisions WHERE tenant_id = ${t.tenant.id}::uuid`)).rejects.toThrow();
  });

  it("restores a revision into the draft without publishing it", async () => {
    const revisions = await listWebsiteRevisions(t.ctx);
    const oldest = revisions[revisions.length - 1];
    expect(revisions[0].isLive).toBe(true);
    await restoreRevisionToDraft(t.ctx, oldest.id, meta);
    const w = await getWebsite(t.ctx);
    expect(w.templateVersion).toBe("1.0.0");
    expect(w.content.theme.palette).toBe("hijau");
    expect(w.hasUnpublishedChanges).toBe(true);
    const live = await withTenant(t.tenant.id, (tx) => loadPublishedWebsite(tx, t.tenant.id));
    expect(live?.release.version).toBe("1.1.0");
  });

  it("isolates websites between tenants", async () => {
    const revisions = await listWebsiteRevisions(t.ctx);
    await expectAppError(restoreRevisionToDraft(other.ctx, revisions[0].id, meta), "NOT_FOUND");
    expect(await listWebsiteRevisions(other.ctx)).toEqual([]);
    const rows = await withTenant(other.tenant.id, (tx) => tx.websiteRevision.findMany({ where: {} }));
    expect(rows).toEqual([]); // RLS: other tenant's revisions are invisible
  });

  it("enforces website.update, website.publish and seo.manage", async () => {
    const staff = await createUser("Staf Website");
    await addMember(t.ctx, { email: staff.email, role: "STAFF", permissions: ["website.update"] }, meta);
    const staffCtx = await contextFor(staff.id, t.tenant.id);
    await getWebsite(staffCtx);
    await saveWebsiteDraft(staffCtx, { templateKey: "sederhana", templateVersion: "1.1.0", content: content() }, meta);
    await expectAppError(publishWebsite(staffCtx, meta), "FORBIDDEN");
    await expectAppError(updateWebsiteSettings(staffCtx, { llmsTxtEnabled: false }, meta), "FORBIDDEN");
  });
});
