import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PLATFORM_NAME } from "@/lib/brand";
import { requirePageUser } from "@/server/http/page-auth";
import { UserMenu } from "./user-menu";

/** Header for account-level pages (business picker, onboarding). */
export function TopBar() {
  return (
    <header className="sticky top-0 z-40 flex h-[calc(3.5rem+var(--safe-top))] items-center justify-between border-b bg-background/95 px-4 pt-(--safe-top) backdrop-blur sm:static sm:h-14 sm:bg-background sm:px-6 sm:pt-0">
      <Link href="/dashboard" className="text-sm font-semibold tracking-tight max-md:-mx-2 max-md:flex max-md:min-h-11 max-md:items-center max-md:px-2">
        {PLATFORM_NAME}
      </Link>
      <Suspense fallback={<Skeleton className="size-8 rounded-full" />}>
        <CurrentUserMenu />
      </Suspense>
    </header>
  );
}

async function CurrentUserMenu() {
  const user = await requirePageUser();
  return <UserMenu name={user.name} email={user.email} />;
}
