"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Feather, FileText, Settings } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/dashboard", match: (p: string) => p === "/dashboard", icon: Feather, key: "generate" },
  {
    href: "/dashboard/history",
    match: (p: string) => p === "/dashboard/history" || p.startsWith("/dashboard/history/"),
    icon: FileText,
    key: "history",
  },
  {
    href: "/dashboard/settings",
    match: (p: string) => p === "/dashboard/settings" || p.startsWith("/dashboard/settings/"),
    icon: Settings,
    key: "settings",
  },
] as const;

export function BottomNav({ activePath }: { activePath?: string } = {}) {
  const pathname = usePathname();
  const { t } = useLanguage();
  const rawPath = activePath ?? pathname ?? "";
  const currentPath =
    rawPath.length > 1 && rawPath.endsWith("/") ? rawPath.slice(0, -1) : rawPath;
  const labels: Record<(typeof TABS)[number]["key"], string> = {
    generate: t.nav.generate,
    history: t.nav.history,
    settings: t.nav.settings,
  };

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-50 border-t border-border bg-card"
    >
      <div className="grid grid-cols-3 px-2 pb-safe">
        {TABS.map((tab) => {
          const active = tab.match(currentPath);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "touch-target relative flex flex-col items-center justify-center gap-1 pt-2.5 pb-2 px-1 rounded-md text-xs leading-4 transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-3px]",
                active
                  ? "text-primary font-semibold"
                  : "text-muted-foreground font-medium hover:text-foreground active:text-foreground"
              )}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-4 -top-px mx-auto h-[2px] max-w-12 bg-primary"
                />
              )}
              <Icon
                className="h-4 w-4 shrink-0"
                strokeWidth={active ? 2.2 : 1.75}
                aria-hidden="true"
              />
              <span className="max-w-full truncate">{labels[tab.key]}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
