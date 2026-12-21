import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { env } from "@/server/config/env";
import { requirePageUser } from "@/server/http/page-auth";
import { CreateBusinessForm } from "./create-business-form";

export const metadata: Metadata = { title: "Buat bisnis" };

export default function NewBusinessPage() {
  return (
    <>
      <h1 className="text-[1.375rem] leading-tight font-bold tracking-tight md:text-2xl">Buat bisnis</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Nama dan alamat ini bisa dipakai untuk website toko Anda. Nama bisnis dapat diubah kapan saja.
      </p>
      <div className="mt-6 rounded-lg border bg-background p-5 sm:p-6">
        <Suspense fallback={<FormSkeleton />}>
          <Form />
        </Suspense>
      </div>
    </>
  );
}

async function Form() {
  await requirePageUser();
  return <CreateBusinessForm rootDomain={env().PLATFORM_ROOT_DOMAIN} />;
}

function FormSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-32" />
    </div>
  );
}
