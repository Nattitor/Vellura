"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Camera, Trash2, Settings, LogOut, BookOpen } from "lucide-react";
import { VelluraLogo } from "@/components/ui/vellura-logo";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { logout } from "@/app/actions/auth";
import { useLanguage } from "@/components/providers/language-provider";
import { useAvatar } from "@/components/providers/avatar-provider";
import { useQuota } from "@/components/providers/quota-provider";
import { DEFAULT_DAILY_LIMIT } from "@/utils/limits";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  {
    href: "/dashboard",
    match: (path: string) => path === "/dashboard",
    key: "generate",
  },
  {
    href: "/dashboard/history",
    match: (path: string) =>
      path === "/dashboard/history" || path.startsWith("/dashboard/history/"),
    key: "history",
  },
  {
    href: "/dashboard/settings",
    match: (path: string) =>
      path === "/dashboard/settings" || path.startsWith("/dashboard/settings/"),
    key: "settings",
  },
] as const;

export function Topbar({
  userEmail,
  activePath,
}: {
  userEmail: string;
  activePath?: string;
}) {
  const pathname = usePathname();
  const { t } = useLanguage();
  const { avatarUrl, uploadAvatar, removeAvatar } = useAvatar();
  const { dailyLimit } = useQuota();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const rawPath = activePath ?? pathname ?? "";
  const currentPath =
    rawPath.length > 1 && rawPath.endsWith("/") ? rawPath.slice(0, -1) : rawPath;
  const navLabels: Record<(typeof NAV_ITEMS)[number]["key"], string> = {
    generate: t.nav.generate,
    history: t.nav.history,
    settings: t.nav.settings,
  };
  const isSettingsActive = NAV_ITEMS[2].match(currentPath);
  const userInitial = (userEmail.trim().charAt(0) || "U").toUpperCase();

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await uploadAvatar(file);
      e.target.value = "";
    }
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-card">
      <div className="mx-auto max-w-6xl px-3 sm:px-4 lg:px-6 h-16 flex items-center justify-between gap-2">
        <div className="flex items-center shrink-0">
          <Link
            href="/dashboard"
            aria-label="Vellura"
            className="touch-target flex items-center gap-2 sm:gap-2.5 text-foreground rounded-sm focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
          >
            <VelluraLogo aria-hidden="true" className="w-6 h-6 sm:w-7 sm:h-7 text-primary shrink-0" />
            <span className="font-serif font-semibold text-lg sm:text-xl tracking-tight leading-none">
              Vellura
            </span>
          </Link>
        </div>

        <nav aria-label="Primary" className="hidden md:flex items-stretch h-full gap-4 lg:gap-7">
          {NAV_ITEMS.map((item) => {
            const active = item.match(currentPath);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group relative inline-flex items-center px-1.5 text-sm whitespace-nowrap transition-colors rounded-sm focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-3px]",
                  active
                    ? "text-primary font-semibold"
                    : "text-muted-foreground font-medium hover:text-foreground"
                )}
              >
                <span>{navLabels[item.key]}</span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute inset-x-0 -bottom-px h-[2px] transition-opacity",
                    active
                      ? "bg-primary opacity-100"
                      : "bg-primary/35 opacity-0 group-hover:opacity-100"
                  )}
                />
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <div
            aria-live="polite"
            aria-label={`${dailyLimit} ${t.nav.limitLeft}`}
            className="flex items-center px-2 sm:px-2.5 py-1 rounded-md border border-border bg-background text-xs tabular-nums shrink-0"
          >
            <span className="font-semibold text-primary">{dailyLimit}</span>
            <span className="min-[420px]:hidden font-medium text-muted-foreground">
              /{DEFAULT_DAILY_LIMIT}
            </span>
            <span className="hidden min-[420px]:inline ml-1 font-medium text-muted-foreground">
              {t.nav.limitLeft}
            </span>
          </div>

          <ThemeToggle className="min-h-11 min-w-11 md:min-h-9 md:min-w-9 lg:min-w-0 lg:px-2.5 gap-1.5 px-0 text-xs text-muted-foreground hover:text-foreground hover:bg-secondary dark:hover:bg-secondary cursor-pointer rounded-md [&>span]:hidden lg:[&>span]:inline focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 focus-visible:ring-0 focus-visible:border-transparent" />

          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/png, image/jpeg, image/webp"
            className="hidden"
          />

          <div className="relative" ref={dropdownRef}>
            <button
              ref={triggerRef}
              type="button"
              onClick={() => setIsOpen((prev) => !prev)}
              className="touch-target rounded-full transition-colors flex items-center justify-center cursor-pointer hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
              aria-label={t.nav.account}
              aria-expanded={isOpen}
              aria-haspopup="menu"
            >
              <Avatar className="h-8 w-8 border border-border">
                {avatarUrl ? <AvatarImage src={avatarUrl} alt={t.nav.account} /> : null}
                <AvatarFallback className="bg-secondary text-xs font-semibold text-secondary-foreground">
                  {userInitial}
                </AvatarFallback>
              </Avatar>
            </button>

            {isOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-2 w-64 max-w-[calc(100vw-1.5rem)] bg-popover text-popover-foreground border border-border shadow-lg p-1.5 rounded-xl z-50"
              >
                <div className="p-2 flex items-center gap-3">
                  <button
                    type="button"
                    aria-label={t.nav.changeAvatar}
                    onClick={() => fileInputRef.current?.click()}
                    className="relative group/avatar cursor-pointer rounded-full touch-target flex items-center justify-center shrink-0 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
                  >
                    <Avatar className="h-10 w-10 border border-border">
                      {avatarUrl ? <AvatarImage src={avatarUrl} alt={t.nav.account} /> : null}
                      <AvatarFallback className="bg-secondary text-sm font-semibold text-secondary-foreground">
                        {userInitial}
                      </AvatarFallback>
                    </Avatar>
                  </button>
                  <div className="flex flex-col min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground truncate">{t.nav.account}</p>
                    <p className="text-xs text-muted-foreground truncate" title={userEmail}>
                      {userEmail}
                    </p>
                  </div>
                </div>

                <div className="h-px bg-border my-1" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    fileInputRef.current?.click();
                    setIsOpen(false);
                  }}
                  className="w-full hover:bg-secondary text-foreground transition-colors touch-target cursor-pointer py-2 px-2.5 text-xs flex items-center gap-2.5 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]"
                >
                  <Camera className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                  <span>{t.nav.changeAvatar}</span>
                </button>

                {avatarUrl && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      removeAvatar();
                      setIsOpen(false);
                    }}
                    className="w-full hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors touch-target cursor-pointer py-2 px-2.5 text-xs flex items-center gap-2.5 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>{t.nav.removeAvatar}</span>
                  </button>
                )}

                <Link
                  role="menuitem"
                  href="/dashboard/settings"
                  aria-current={isSettingsActive ? "page" : undefined}
                  onClick={() => setIsOpen(false)}
                  className={cn(
                    "w-full hover:bg-secondary transition-colors touch-target cursor-pointer py-2 px-2.5 text-xs rounded-lg flex items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]",
                    isSettingsActive ? "text-primary font-semibold" : "text-foreground"
                  )}
                >
                  <Settings
                    className={cn("w-4 h-4", isSettingsActive ? "text-primary" : "text-muted-foreground")}
                    aria-hidden="true"
                  />
                  <span>{t.nav.settings}</span>
                </Link>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent("open-onboarding-wizard"));
                    setIsOpen(false);
                  }}
                  className="w-full hover:bg-secondary text-foreground transition-colors touch-target cursor-pointer py-2 px-2.5 text-xs rounded-lg flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]"
                >
                  <BookOpen className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                  <span>{t.nav.quickSetup}</span>
                </button>

                <div className="h-px bg-border my-1" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => logout()}
                  className="w-full text-destructive-text hover:bg-destructive/10 transition-colors touch-target cursor-pointer py-2 px-2.5 text-xs flex items-center gap-2.5 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>{t.nav.logout}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
