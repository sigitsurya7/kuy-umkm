import type { Viewport } from "next";
import { TopBar } from "@/components/app/top-bar";

export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function AccountLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="flex min-h-dvh flex-col bg-muted/30">
      <TopBar />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-6 pb-[calc(2.5rem+var(--safe-bottom))] sm:px-6 sm:py-10">{children}</main>
    </div>
  );
}
