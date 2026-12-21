import { Boxes, Globe, Receipt } from "lucide-react";
import Link from "next/link";
import { BrandMark, Wordmark } from "@/components/app/brand";
import { PLATFORM_NAME } from "@/lib/brand";

/**
 * Sign-in and registration. Phones: the form alone under the brand. Wide
 * screens: the form on a card beside a short brand panel saying what the
 * product does (no invented figures or testimonials).
 */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh bg-canvas">
      <aside className="relative hidden w-[26rem] shrink-0 flex-col justify-between overflow-hidden bg-primary p-10 text-primary-foreground lg:flex xl:w-[30rem]">
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-primary-foreground/6" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 -left-16 size-80 rounded-full bg-brand/15" />
        <Link href="/" className="relative flex items-center gap-2.5 text-lg font-extrabold tracking-tight">
          <span className="flex size-9 items-center justify-center rounded-[10px] bg-primary-foreground">
            <BrandMark className="size-9" />
          </span>
          {PLATFORM_NAME}
        </Link>
        <div className="relative">
          <p className="text-2xl leading-snug font-bold tracking-tight text-balance">Kelola usaha Anda dari satu tempat, kuy!</p>
          <ul className="mt-6 space-y-4 text-sm text-primary-foreground/85">
            <Point icon={Receipt}>Terima dan proses pesanan dari website toko Anda.</Point>
            <Point icon={Boxes}>Pantau stok di beberapa gudang, lengkap dengan pembelian ke pemasok.</Point>
            <Point icon={Globe}>Terbitkan website toko dengan domain Anda sendiri.</Point>
          </ul>
        </div>
        <p className="relative text-xs text-primary-foreground/60">Platform manajemen usaha untuk UMKM Indonesia.</p>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="px-6 py-5 lg:hidden">
          <Link href="/" aria-label={PLATFORM_NAME} className="inline-flex items-center gap-2.5">
            <BrandMark className="size-8" />
            <Wordmark />
          </Link>
        </header>
        <main className="flex flex-1 items-start justify-center px-4 pt-4 pb-16 sm:pt-12 lg:items-center lg:pt-0">
          <div className="w-full max-w-sm sm:max-w-md sm:rounded-2xl sm:bg-card sm:p-8 sm:shadow-sm sm:ring-1 sm:ring-border">{children}</div>
        </main>
      </div>
    </div>
  );
}

function Point({ icon: Icon, children }: { icon: typeof Receipt; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-foreground/12">
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="pt-1.5">{children}</span>
    </li>
  );
}
