import type { Viewport } from "next";
import { Suspense } from "react";
import { AppFooter } from "@/components/app/app-footer";
import { AppHeader } from "@/components/app/app-header";
import { AppShell, Workspace } from "@/components/app/shell";
import { ShellSkeleton } from "@/components/app/shell-skeleton";
import { requirePageUser } from "@/server/http/page-auth";

export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content" };

/** Account-level pages (business picker, onboarding, account): header and footer, no sidebar. */
export default function AccountLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <AccountShell>{children}</AccountShell>
    </Suspense>
  );
}

async function AccountShell({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser();
  return (
    <AppShell
      header={
        <AppHeader
          homeHref="/dashboard"
          home={{ href: "/dashboard", label: "Bisnis Anda" }}
          contextLabel="Akun"
          items={[
            { href: "/dashboard", label: "Bisnis Anda", icon: "store", exact: true },
            { href: "/dashboard/new", label: "Buat bisnis", icon: "building" },
            { href: "/dashboard/account", label: "Akun", icon: "account" },
          ]}
          user={{ name: user.name, email: user.email }}
        />
      }
      footer={<AppFooter />}
    >
      <Workspace width="narrow">{children}</Workspace>
    </AppShell>
  );
}
