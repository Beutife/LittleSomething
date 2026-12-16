"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui";

const LINKS = [
  ["/dashboard", "Overview"],
  ["/dashboard/profile", "Page & profile"],
  ["/dashboard/wishlist", "Wishlist"],
  ["/dashboard/goals", "Group goals"],
  ["/dashboard/gifts", "Gifts"],
  ["/dashboard/messages", "Messages"],
  ["/dashboard/payments", "Receive gifts"],
] as const;

export function DashboardNav({ isAdmin }: { isAdmin: boolean }) {
  const path = usePathname();
  const links = isAdmin ? [...LINKS, ["/admin", "Admin"] as const] : LINKS;
  return (
    <nav aria-label="Dashboard" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex gap-2 md:flex-col">
        {links.map(([href, label]) => {
          const active = href === "/dashboard" ? path === href : path.startsWith(href);
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? "page" : undefined}
                className={cn("block whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition md:rounded-xl",
                  active ? "bg-plum text-white" : "text-plum hover:bg-plum-100")}>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
