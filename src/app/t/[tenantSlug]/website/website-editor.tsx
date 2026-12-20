"use client";

import { ArrowDown, ArrowUp, ExternalLink, Loader2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { StickyActions } from "@/components/app/sticky-actions";
import { ImageUpload } from "@/components/forms/image-upload";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, api } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { SECTION_LABELS, type Section, type SectionType } from "@/server/modules/website/sections";
import {
  FONTS,
  PALETTES,
  RESERVED_PAGE_SLUGS,
  findRelease,
  latestReleases,
  migrateContent,
  type FontStyle,
  type Palette,
  type WebsiteContent,
  type WebsitePage,
} from "@/server/modules/website/templates";
import type { WebsiteEditorContext, WebsiteView } from "@/server/modules/website/website.service";

type Revision = { id: string; number: number; template: string; publishedAt: string; publishedBy: string | null; isLive: boolean };
type Draft = { templateKey: string; templateVersion: string; content: WebsiteContent };
type Issue = { path: string; message: string };

const newId = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;

/** New sections start empty: the owner writes every text; nothing is invented. */
function blankSection(type: SectionType): Section {
  const id = newId(type.toLowerCase());
  switch (type) {
    case "hero":
      return { id, type, heading: "", subheading: "", image: null, action: "products", actionLabel: "" };
    case "text":
      return { id, type, heading: "", blocks: [{ type: "paragraph", text: "" }] };
    case "products":
      return { id, type, heading: "", source: "latest", categoryId: null, limit: 8 };
    case "categories":
      return { id, type, heading: "" };
    case "faq":
      return { id, type, heading: "", items: [{ question: "", answer: "" }] };
    case "contact":
      return { id, type, heading: "", showHours: true };
    case "imageText":
      return { id, type, heading: "", text: "", image: { mediaId: "", alt: "" }, imagePosition: "left" };
  }
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

export function WebsiteEditor({
  tenantId,
  website,
  editor,
  revisions,
  canPublish,
}: {
  tenantId: string;
  website: WebsiteView;
  editor: WebsiteEditorContext;
  revisions: Revision[];
  canPublish: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>({ templateKey: website.templateKey, templateVersion: website.templateVersion, content: website.content });
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<null | "save" | "publish" | "restore">(null);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [media, setMedia] = useState<Record<string, string>>(editor.media);
  const [pageIndex, setPageIndex] = useState(0);
  const release = findRelease(draft.templateKey, draft.templateVersion);
  const page = draft.content.pages[pageIndex] ?? draft.content.pages[0];
  const base = `/api/v1/tenants/${tenantId}/website`;

  function update(fn: (c: WebsiteContent) => WebsiteContent) {
    setDraft((d) => ({ ...d, content: fn(d.content) }));
    setDirty(true);
  }
  const updatePage = (fn: (p: WebsitePage) => WebsitePage) => update((c) => ({ ...c, pages: c.pages.map((p, i) => (i === pageIndex ? fn(p) : p)) }));
  const updateSection = (index: number, next: Section) => updatePage((p) => ({ ...p, sections: p.sections.map((s, i) => (i === index ? next : s)) }));

  function switchRelease(key: string, version: string) {
    const target = findRelease(key, version);
    if (!target) return;
    const migrated = migrateContent(draft.content, target);
    if (!migrated.ok) {
      toast.error(`Template ini tidak punya bagian: ${migrated.unsupported.map((t) => SECTION_LABELS[t].label).join(", ")}. Hapus bagian itu dulu.`);
      return;
    }
    setDraft({ templateKey: target.key, templateVersion: target.version, content: migrated.content });
    setDirty(true);
  }

  async function save(): Promise<boolean> {
    setBusy("save");
    setIssues([]);
    try {
      await api(base, { method: "PUT", body: draft });
      setDirty(false);
      toast.success("Draf disimpan.");
      router.refresh();
      return true;
    } catch (e) {
      showError(e);
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function publish() {
    if (dirty && !(await save())) return;
    setBusy("publish");
    try {
      const { revision } = await api<{ revision: { number: number } }>(`${base}/publish`, { method: "POST" });
      toast.success(`Website diterbitkan (revisi #${revision.number}).`);
      router.refresh();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  }

  async function restore(rev: Revision) {
    if (dirty && !window.confirm("Perubahan yang belum disimpan akan hilang. Lanjutkan?")) return;
    setBusy("restore");
    try {
      const { website: w } = await api<{ website: WebsiteView }>(`${base}/revisions/${rev.id}/restore`, { method: "POST" });
      setDraft({ templateKey: w.templateKey, templateVersion: w.templateVersion, content: w.content });
      setDirty(false);
      setPageIndex(0);
      toast.success(`Revisi #${rev.number} dipulihkan ke draf. Terbitkan untuk menayangkannya.`);
      router.refresh();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  }

  function showError(e: unknown) {
    if (e instanceof ApiError) {
      const list = e.details?.issues;
      if (Array.isArray(list)) setIssues(list.filter((i): i is Issue => typeof i?.path === "string" && typeof i?.message === "string"));
      toast.error(e.message);
    } else toast.error("Terjadi kesalahan tak terduga. Silakan coba lagi.");
  }

  function addPage() {
    const id = newId("halaman");
    update((c) => ({ ...c, pages: [...c.pages, { id, kind: "custom", slug: "", showInNav: true, title: "", seoTitle: "", seoDescription: "", sections: [] }] }));
    setPageIndex(draft.content.pages.length);
  }

  const publishedLabel = website.published
    ? `Revisi #${website.published.number} tayang sejak ${formatDateTime(website.published.publishedAt)}`
    : "Belum pernah diterbitkan — situs hanya menampilkan halaman “sedang disiapkan”.";

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 text-sm">
            <p>{publishedLabel}</p>
            {(dirty || website.hasUnpublishedChanges) && (
              <p className="text-amber-700 dark:text-amber-400">{dirty ? "Ada perubahan yang belum disimpan." : "Draf berbeda dari versi yang tayang."}</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {editor.siteUrl && (
              <Button variant="outline" render={<a href={editor.siteUrl} target="_blank" rel="noopener" />} nativeButton={false}>
                <ExternalLink /> Lihat situs
              </Button>
            )}
            <Button variant="outline" onClick={save} disabled={busy !== null || !dirty}>
              {busy === "save" && <Loader2 className="animate-spin" />} Simpan draf
            </Button>
            {canPublish && (
              <Button onClick={publish} disabled={busy !== null}>
                {busy === "publish" && <Loader2 className="animate-spin" />} Terbitkan
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {issues.length > 0 && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p className="font-medium text-destructive">Perbaiki isian berikut:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {issues.map((i, n) => (
              <li key={n}>
                <span className="text-muted-foreground">{describePath(i.path, draft.content)}:</span> {i.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Template & tampilan</CardTitle>
          <CardDescription>
            {release ? `${release.name} versi ${release.version}. ${release.description}` : "Template tidak dikenal."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <LabeledField label="Template" id="w-template">
            <NativeSelect
              id="w-template"
              value={draft.templateKey}
              onChange={(e) => {
                const target = latestReleases().find((r) => r.key === e.target.value);
                if (target) switchRelease(target.key, target.version);
              }}
            >
              {latestReleases().map((r) => (
                <option key={r.key} value={r.key}>
                  {r.name}
                </option>
              ))}
            </NativeSelect>
          </LabeledField>
          <LabeledField label="Warna" id="w-palette">
            <NativeSelect
              id="w-palette"
              value={draft.content.theme.palette}
              onChange={(e) => {
                const palette = Object.keys(PALETTES).find((k): k is Palette => k === e.target.value);
                if (palette) update((c) => ({ ...c, theme: { ...c.theme, palette } }));
              }}
            >
              {Object.entries(PALETTES).map(([k, p]) => (
                <option key={k} value={k}>
                  {p.label}
                </option>
              ))}
            </NativeSelect>
          </LabeledField>
          <LabeledField label="Huruf" id="w-font">
            <NativeSelect
              id="w-font"
              value={draft.content.theme.font}
              onChange={(e) => {
                const font = Object.keys(FONTS).find((k): k is FontStyle => k === e.target.value);
                if (font) update((c) => ({ ...c, theme: { ...c.theme, font } }));
              }}
            >
              {Object.entries(FONTS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </LabeledField>
          {website.upgrade && draft.templateVersion === website.templateVersion && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3 text-sm sm:col-span-3">
              <span>
                Versi {website.upgrade.version} tersedia: {website.upgrade.changes}
              </span>
              <Button size="sm" variant="outline" onClick={() => website.upgrade && switchRelease(draft.templateKey, website.upgrade.version)}>
                Perbarui template
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Halaman</CardTitle>
          <CardDescription>Beranda selalu ada. Halaman tambahan tampil di alamat /nama-halaman.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {draft.content.pages.map((p, i) => (
              <Button key={p.id} size="sm" variant={i === pageIndex ? "default" : "outline"} onClick={() => setPageIndex(i)}>
                {p.kind === "home" ? "Beranda" : p.title || "Halaman baru"}
              </Button>
            ))}
            <Button size="sm" variant="ghost" onClick={addPage} disabled={draft.content.pages.length >= 20}>
              <Plus /> Tambah halaman
            </Button>
          </div>
          {page && <PageSettings page={page} onChange={updatePage} onDelete={page.kind === "custom" ? () => {
            update((c) => ({ ...c, pages: c.pages.filter((p) => p.id !== page.id) }));
            setPageIndex(0);
          } : undefined} />}
        </CardContent>
      </Card>

      {page && (
        <Card>
          <CardHeader>
            <CardTitle>Bagian di halaman “{page.kind === "home" ? "Beranda" : page.title || "Halaman baru"}”</CardTitle>
            <CardDescription>Bagian pertama memuat judul utama (H1) halaman.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {page.sections.length === 0 && <p className="text-sm text-muted-foreground">Belum ada bagian.</p>}
            {page.sections.map((s, i) => (
              <div key={s.id} className="space-y-3 rounded-lg border p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">{SECTION_LABELS[s.type].label}</p>
                  <div className="flex gap-1">
                    <Button size="icon-sm" variant="ghost" aria-label="Naikkan" disabled={i === 0} onClick={() => updatePage((p) => ({ ...p, sections: move(p.sections, i, -1) }))}>
                      <ArrowUp />
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label="Turunkan" disabled={i === page.sections.length - 1} onClick={() => updatePage((p) => ({ ...p, sections: move(p.sections, i, 1) }))}>
                      <ArrowDown />
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label="Hapus bagian" onClick={() => updatePage((p) => ({ ...p, sections: p.sections.filter((_, j) => j !== i) }))}>
                      <Trash2 />
                    </Button>
                  </div>
                </div>
                <SectionForm
                  section={s}
                  onChange={(next) => updateSection(i, next)}
                  tenantId={tenantId}
                  categories={editor.categories}
                  media={media}
                  onMedia={(id, url) => setMedia((m) => ({ ...m, [id]: url }))}
                />
              </div>
            ))}
            {release && page.sections.length < 30 && (
              <NativeSelect
                aria-label="Tambah bagian"
                value=""
                onChange={(e) => {
                  const type = release.sections.find((t) => t === e.target.value);
                  if (type) updatePage((p) => ({ ...p, sections: [...p.sections, blankSection(type)] }));
                }}
                className="max-w-xs"
              >
                <option value="">+ Tambah bagian…</option>
                {release.sections.map((t) => (
                  <option key={t} value={t}>
                    {SECTION_LABELS[t].label} — {SECTION_LABELS[t].description}
                  </option>
                ))}
              </NativeSelect>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Riwayat terbit</CardTitle>
          <CardDescription>Setiap penerbitan disimpan permanen. Memulihkan revisi menyalinnya ke draf; versi tayang tidak berubah sampai Anda menerbitkan lagi.</CardDescription>
        </CardHeader>
        <CardContent>
          {revisions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Belum ada revisi.</p>
          ) : (
            <ul className="divide-y text-sm">
              {revisions.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium">#{r.number}</span> · {formatDateTime(r.publishedAt)} · {r.template}
                    {r.publishedBy && <span className="text-muted-foreground"> · {r.publishedBy}</span>}
                    {r.isLive && <Badge className="ml-2">Tayang</Badge>}
                  </span>
                  <Button size="sm" variant="outline" onClick={() => restore(r)} disabled={busy !== null}>
                    Pulihkan ke draf
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Phones: the save/publish buttons at the top scroll far out of reach
          while editing sections, so repeat them (same handlers) above the
          bottom navigation whenever there is something to save or publish. */}
      {(dirty || (canPublish && website.hasUnpublishedChanges)) && (
        <StickyActions className="md:hidden">
          <Button variant="outline" className="flex-1" onClick={save} disabled={busy !== null || !dirty}>
            {busy === "save" && <Loader2 className="animate-spin" />} Simpan draf
          </Button>
          {canPublish && (
            <Button className="flex-1" onClick={publish} disabled={busy !== null}>
              {busy === "publish" && <Loader2 className="animate-spin" />} Terbitkan
            </Button>
          )}
        </StickyActions>
      )}
    </div>
  );
}

function move<T>(list: T[], index: number, delta: number): T[] {
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(index + delta, 0, item);
  return next;
}

/** "pages.1.sections.0.heading" → "Tentang kami › bagian 1 › heading". */
function describePath(path: string, content: WebsiteContent): string {
  const parts = path.split(".");
  if (parts[0] !== "pages" || parts[1] === undefined) return path;
  const p = content.pages[Number(parts[1])];
  const pageName = p ? (p.kind === "home" ? "Beranda" : p.title || "Halaman baru") : `Halaman ${Number(parts[1]) + 1}`;
  if (parts[2] === "sections" && parts[3] !== undefined) return `${pageName} › bagian ${Number(parts[3]) + 1}`;
  return `${pageName}${parts[2] ? ` › ${parts[2]}` : ""}`;
}

function LabeledField({ label, id, hint, children }: { label: string; id: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Counter({ value, max }: { value: string; max: number }) {
  return <span className={value.length > max ? "text-destructive" : undefined}>{`${value.length}/${max}`}</span>;
}

function PageSettings({ page, onChange, onDelete }: { page: WebsitePage; onChange: (fn: (p: WebsitePage) => WebsitePage) => void; onDelete?: () => void }) {
  const set = (patch: Partial<Pick<WebsitePage, "title" | "seoTitle" | "seoDescription">>) => onChange((p) => ({ ...p, ...patch }));
  const reserved = page.kind === "custom" && RESERVED_PAGE_SLUGS.has(page.slug);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <LabeledField label="Judul halaman" id={`${page.id}-title`}>
        <Input
          id={`${page.id}-title`}
          value={page.title}
          maxLength={80}
          onChange={(e) => {
            const title = e.target.value;
            onChange((p) => (p.kind === "custom" && (p.slug === "" || p.slug === slugify(p.title)) ? { ...p, title, slug: slugify(title) } : { ...p, title }));
          }}
        />
      </LabeledField>
      {page.kind === "custom" && (
        <LabeledField label="Alamat" id={`${page.id}-slug`} hint={reserved ? <span className="text-destructive">Alamat ini dipakai sistem; pilih yang lain.</span> : `/${page.slug || "nama-halaman"}`}>
          <Input id={`${page.id}-slug`} value={page.slug} maxLength={60} onChange={(e) => onChange((p) => (p.kind === "custom" ? { ...p, slug: slugify(e.target.value) } : p))} />
        </LabeledField>
      )}
      <LabeledField label="Judul SEO (opsional)" id={`${page.id}-seo-title`} hint={<Counter value={page.seoTitle} max={70} />}>
        <Input id={`${page.id}-seo-title`} value={page.seoTitle} onChange={(e) => set({ seoTitle: e.target.value })} />
      </LabeledField>
      <LabeledField label="Deskripsi SEO (opsional)" id={`${page.id}-seo-desc`} hint={<>Ringkasan untuk hasil pencarian. <Counter value={page.seoDescription} max={170} /></>}>
        <Textarea id={`${page.id}-seo-desc`} rows={2} value={page.seoDescription} onChange={(e) => set({ seoDescription: e.target.value })} />
      </LabeledField>
      {page.kind === "custom" && (
        <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={page.showInNav} onCheckedChange={(on) => onChange((p) => (p.kind === "custom" ? { ...p, showInNav: on === true } : p))} />
            Tampilkan di menu navigasi
          </label>
          {onDelete && (
            <Button size="sm" variant="destructive" onClick={onDelete}>
              <Trash2 /> Hapus halaman
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function SectionForm({
  section: s,
  onChange,
  tenantId,
  categories,
  media,
  onMedia,
}: {
  section: Section;
  onChange: (s: Section) => void;
  tenantId: string;
  categories: { id: string; name: string }[];
  media: Record<string, string>;
  onMedia: (id: string, url: string) => void;
}) {
  const heading = (required: boolean) => (
    <LabeledField label={required ? "Judul" : "Judul (opsional)"} id={`${s.id}-heading`}>
      <Input id={`${s.id}-heading`} value={s.heading} maxLength={120} onChange={(e) => onChange({ ...s, heading: e.target.value })} />
    </LabeledField>
  );
  switch (s.type) {
    case "hero":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          {heading(true)}
          <LabeledField label="Tombol" id={`${s.id}-action`}>
            <NativeSelect
              id={`${s.id}-action`}
              value={s.action}
              onChange={(e) => {
                const action = (["none", "products", "whatsapp", "contact"] as const).find((a) => a === e.target.value);
                if (action) onChange({ ...s, action });
              }}
            >
              <option value="products">Ke daftar produk</option>
              <option value="whatsapp">Chat WhatsApp (jika nomor terisi)</option>
              <option value="contact">Ke halaman kontak</option>
              <option value="none">Tanpa tombol</option>
            </NativeSelect>
          </LabeledField>
          <div className="sm:col-span-2">
            <LabeledField label="Subjudul (opsional)" id={`${s.id}-sub`}>
              <Textarea id={`${s.id}-sub`} rows={2} value={s.subheading} onChange={(e) => onChange({ ...s, subheading: e.target.value })} />
            </LabeledField>
          </div>
          {s.action !== "none" && (
            <LabeledField label="Teks tombol (opsional)" id={`${s.id}-label`}>
              <Input id={`${s.id}-label`} value={s.actionLabel} maxLength={40} onChange={(e) => onChange({ ...s, actionLabel: e.target.value })} />
            </LabeledField>
          )}
          <ImageFields
            tenantId={tenantId}
            id={s.id}
            image={s.image}
            media={media}
            onMedia={onMedia}
            onChange={(image) => onChange({ ...s, image })}
            optional
          />
        </div>
      );
    case "text":
      return (
        <div className="space-y-3">
          {heading(false)}
          {s.blocks.map((b, i) => (
            <div key={i} className="flex gap-2">
              <Textarea
                aria-label={b.type === "list" ? `Daftar ${i + 1} (satu poin per baris)` : `Paragraf ${i + 1}`}
                rows={3}
                value={b.type === "paragraph" ? b.text : b.items.join("\n")}
                placeholder={b.type === "list" ? "Satu poin per baris" : undefined}
                onChange={(e) =>
                  onChange({
                    ...s,
                    blocks: s.blocks.map((x, j) =>
                      j !== i ? x : x.type === "paragraph" ? { ...x, text: e.target.value } : { ...x, items: e.target.value.split("\n") },
                    ),
                  })
                }
              />
              <Button size="icon-sm" variant="ghost" aria-label="Hapus blok" disabled={s.blocks.length === 1} onClick={() => onChange({ ...s, blocks: s.blocks.filter((_, j) => j !== i) })}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => onChange({ ...s, blocks: [...s.blocks, { type: "paragraph", text: "" }] })}>
              <Plus /> Paragraf
            </Button>
            <Button size="sm" variant="outline" onClick={() => onChange({ ...s, blocks: [...s.blocks, { type: "list", items: [""] }] })}>
              <Plus /> Daftar poin
            </Button>
          </div>
        </div>
      );
    case "products":
      return (
        <div className="grid gap-3 sm:grid-cols-3">
          {heading(true)}
          <LabeledField label="Sumber" id={`${s.id}-source`}>
            <NativeSelect
              id={`${s.id}-source`}
              value={s.source === "category" ? (s.categoryId ?? "") : "latest"}
              onChange={(e) => onChange(e.target.value === "latest" ? { ...s, source: "latest", categoryId: null } : { ...s, source: "category", categoryId: e.target.value })}
            >
              <option value="latest">Produk terbaru</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  Kategori: {c.name}
                </option>
              ))}
            </NativeSelect>
          </LabeledField>
          <LabeledField label="Jumlah" id={`${s.id}-limit`}>
            <Input id={`${s.id}-limit`} type="number" min={2} max={24} value={s.limit} onChange={(e) => onChange({ ...s, limit: Number(e.target.value) })} />
          </LabeledField>
        </div>
      );
    case "categories":
      return (
        <div className="space-y-2">
          {heading(true)}
          <p className="text-xs text-muted-foreground">Menampilkan kategori yang punya produk terbit.</p>
        </div>
      );
    case "faq":
      return (
        <div className="space-y-3">
          {heading(true)}
          {s.items.map((item, i) => (
            <div key={i} className="space-y-2 rounded-md bg-muted/50 p-3">
              <div className="flex gap-2">
                <Input aria-label={`Pertanyaan ${i + 1}`} placeholder="Pertanyaan" value={item.question} onChange={(e) => onChange({ ...s, items: s.items.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)) })} />
                <Button size="icon-sm" variant="ghost" aria-label="Hapus pertanyaan" disabled={s.items.length === 1} onClick={() => onChange({ ...s, items: s.items.filter((_, j) => j !== i) })}>
                  <Trash2 />
                </Button>
              </div>
              <Textarea aria-label={`Jawaban ${i + 1}`} placeholder="Jawaban" rows={2} value={item.answer} onChange={(e) => onChange({ ...s, items: s.items.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)) })} />
            </div>
          ))}
          <Button size="sm" variant="outline" disabled={s.items.length >= 30} onClick={() => onChange({ ...s, items: [...s.items, { question: "", answer: "" }] })}>
            <Plus /> Pertanyaan
          </Button>
        </div>
      );
    case "contact":
      return (
        <div className="space-y-3">
          {heading(true)}
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={s.showHours} onCheckedChange={(on) => onChange({ ...s, showHours: on === true })} />
            Tampilkan jam buka
          </label>
          <p className="text-xs text-muted-foreground">Alamat, WhatsApp, dan jam buka diambil dari Profil bisnis.</p>
        </div>
      );
    case "imageText":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          {heading(true)}
          <LabeledField label="Posisi gambar" id={`${s.id}-pos`}>
            <NativeSelect id={`${s.id}-pos`} value={s.imagePosition} onChange={(e) => onChange({ ...s, imagePosition: e.target.value === "right" ? "right" : "left" })}>
              <option value="left">Kiri</option>
              <option value="right">Kanan</option>
            </NativeSelect>
          </LabeledField>
          <div className="sm:col-span-2">
            <LabeledField label="Teks" id={`${s.id}-text`}>
              <Textarea id={`${s.id}-text`} rows={4} value={s.text} onChange={(e) => onChange({ ...s, text: e.target.value })} />
            </LabeledField>
          </div>
          <ImageFields
            tenantId={tenantId}
            id={s.id}
            image={s.image.mediaId ? s.image : null}
            media={media}
            onMedia={onMedia}
            onChange={(image) => onChange({ ...s, image: image ?? { mediaId: "", alt: "" } })}
          />
        </div>
      );
  }
}

function ImageFields({
  tenantId,
  id,
  image,
  media,
  onMedia,
  onChange,
  optional,
}: {
  tenantId: string;
  id: string;
  image: { mediaId: string; alt: string } | null;
  media: Record<string, string>;
  onMedia: (id: string, url: string) => void;
  onChange: (image: { mediaId: string; alt: string } | null) => void;
  optional?: boolean;
}) {
  const url = image ? media[image.mediaId] : undefined;
  return (
    <div className="grid gap-3 sm:col-span-2 sm:grid-cols-[160px_1fr]">
      <ImageUpload
        tenantId={tenantId}
        label={optional ? "Gambar (opsional)" : "Gambar"}
        aspect="wide"
        value={image && url ? { id: image.mediaId, url } : null}
        onChange={(v) => {
          if (!v) return onChange(null);
          onMedia(v.id, v.url);
          onChange({ mediaId: v.id, alt: image?.alt ?? "" });
        }}
      />
      {image && (
        <LabeledField label="Teks alternatif gambar" id={`${id}-alt`} hint="Jelaskan isi gambar untuk pembaca layar dan mesin pencari.">
          <Input id={`${id}-alt`} value={image.alt} maxLength={150} onChange={(e) => onChange({ ...image, alt: e.target.value })} />
        </LabeledField>
      )}
    </div>
  );
}
