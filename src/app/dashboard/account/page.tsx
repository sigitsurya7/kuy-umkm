import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageUser } from "@/server/http/page-auth";
import { DeleteAccount } from "./delete-account";

export const metadata: Metadata = { title: "Akun" };

export default function AccountPage() {
  return (
    <div className="space-y-8">
      <div>
        <Link href="/dashboard" className="text-sm text-muted-foreground hover:text-foreground max-md:-my-3 max-md:inline-block max-md:py-3">
          ← Bisnis Anda
        </Link>
        <h1 className="mt-2 text-[1.375rem] leading-tight font-bold tracking-tight md:text-2xl">Akun</h1>
      </div>
      <Suspense fallback={<Skeleton className="h-40 w-full" />}>
        <Account />
      </Suspense>
    </div>
  );
}

async function Account() {
  const user = await requirePageUser();
  return (
    <>
      <dl className="grid gap-3 rounded-lg border bg-background p-5 text-sm sm:grid-cols-[8rem_1fr]">
        <dt className="text-muted-foreground">Nama</dt>
        <dd className="font-medium">{user.name}</dd>
        <dt className="text-muted-foreground">Email</dt>
        <dd className="font-medium">{user.email}</dd>
      </dl>
      <section aria-labelledby="delete-account" className="space-y-3 rounded-lg border border-destructive/30 bg-background p-5">
        <h2 id="delete-account" className="text-sm font-medium">
          Hapus akun
        </h2>
        <p className="text-sm text-muted-foreground">
          Nama, email, dan kata sandi Anda dihapus permanen dan Anda keluar dari semua bisnis. Riwayat bisnis (pesanan, stok, log aktivitas) tetap ada tanpa data pribadi Anda.
          Jika Anda satu-satunya pemilik sebuah bisnis, tambahkan pemilik lain dulu atau hubungi dukungan untuk menghapus bisnis tersebut.
        </p>
        <DeleteAccount />
      </section>
    </>
  );
}
