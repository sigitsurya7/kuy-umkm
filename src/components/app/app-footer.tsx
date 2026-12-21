import pkg from "../../../package.json";
import { PLATFORM_NAME } from "@/lib/brand";

/** Year of the build/revalidation (cached: the current time may not be read while prerendering). */
async function copyrightYear() {
  "use cache";
  return new Date().getFullYear();
}

/** Quiet footer under the workspace: product, version, environment. */
export async function AppFooter() {
  const year = await copyrightYear();
  const dev = process.env.NODE_ENV !== "production";
  return (
    <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-4 text-xs text-muted-foreground md:px-2">
      <p>
        © {year} {PLATFORM_NAME} · Platform manajemen usaha untuk UMKM
      </p>
      <p className="flex items-center gap-3">
        <span>Versi {pkg.version}</span>
        {dev && <span className="rounded-full bg-warning-soft px-2 py-0.5 font-medium text-warning">Mode pengembangan</span>}
      </p>
    </footer>
  );
}
