"use client";

import { ArrowLeftRight, ChevronDown, LogOut, ShieldCheck, UserCog } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api-client";
import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";

const LINK_ICONS = { switch: ArrowLeftRight, admin: ShieldCheck };
export type UserMenuLink = { href: string; label: string; icon: keyof typeof LINK_ICONS };

/**
 * Account menu. `showIdentity` adds the name next to the avatar on wide
 * screens (header); `links` adds area shortcuts (switch business, platform
 * admin) above the account entries.
 */
export function UserMenu({ name, email, links = [], showIdentity }: { name: string; email: string; links?: UserMenuLink[]; showIdentity?: boolean }) {
  const router = useRouter();

  async function signOut() {
    try {
      await api("/api/v1/auth/logout", { method: "POST" });
    } catch {
      toast.error("Gagal keluar. Coba lagi.");
      return;
    }
    router.replace("/login");
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Menu akun"
        className={cn(
          "flex items-center gap-2 rounded-full outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 max-md:-m-1.5 max-md:p-1.5",
          showIdentity && "md:rounded-lg md:py-1 md:pr-2 md:pl-1 md:hover:bg-background md:aria-expanded:bg-background",
        )}
      >
        <Avatar className="size-8">
          <AvatarFallback className="bg-secondary text-xs font-semibold text-secondary-foreground">{initials(name)}</AvatarFallback>
        </Avatar>
        {showIdentity && (
          <>
            <span className="hidden max-w-36 truncate text-sm font-medium lg:block">{name}</span>
            <ChevronDown className="hidden size-4 text-muted-foreground md:block" aria-hidden />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-3 font-normal">
            <Avatar className="size-9">
              <AvatarFallback className="bg-secondary text-xs font-semibold text-secondary-foreground">{initials(name)}</AvatarFallback>
            </Avatar>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-foreground">{name}</span>
              <span className="block truncate text-xs text-muted-foreground">{email}</span>
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {links.length > 0 && (
          <>
            <DropdownMenuGroup>
              {links.map((l) => {
                const Icon = LINK_ICONS[l.icon];
                return (
                  <DropdownMenuItem key={l.href} render={<Link href={l.href} />}>
                    <Icon />
                    {l.label}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem render={<Link href="/dashboard/account" />}>
          <UserCog />
          Akun
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={signOut}>
          <LogOut />
          Keluar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
