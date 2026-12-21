import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RedirectIfSignedIn } from "../redirect-if-signed-in";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk" };

export default function LoginPage() {
  return (
    <>
      <Suspense>
        <RedirectIfSignedIn />
      </Suspense>
      <h1 className="text-[1.375rem] leading-tight font-bold tracking-tight md:text-2xl">Masuk ke akun Anda</h1>
      <p className="mt-1 text-sm text-muted-foreground">Kelola bisnis, pesanan, dan website toko Anda.</p>
      <div className="mt-6">
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
      <p className="mt-6 text-sm text-muted-foreground">
        Belum punya akun?{" "}
        <Link href="/register" className="font-medium text-foreground underline underline-offset-4">
          Daftar gratis
        </Link>
      </p>
    </>
  );
}
