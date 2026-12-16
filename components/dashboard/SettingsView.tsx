"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ProfileForm } from "@/components/dashboard/ProfileForm";
import { AIUsageForm } from "@/components/dashboard/AIUsageForm";
import { PreferencesForm } from "@/components/dashboard/PreferencesForm";
import { AdvancedBYOKForm } from "@/components/dashboard/AdvancedBYOKForm";
import { AccountSecurityForm } from "@/components/dashboard/AccountSecurityForm";
import { FileText, KeyRound, ShieldCheck } from "lucide-react";
import { useLanguage } from "@/components/providers/language-provider";
import { handleTabListKeyDown } from "@/utils/tab-navigation";

interface AuthDetails {
  id: string;
  email: string;
  providers: string[];
  hasGoogle: boolean;
  hasPassword: boolean;
  createdAt?: string;
}

interface SettingsViewProps {
  draftScope?: string;
  initialResume: string;
  uiLanguage?: string;
  outputLanguage: string;
  dailyLimit: number;
  hasBYOK: boolean;
  configuredProviders: string[];
  authDetails?: AuthDetails | null;
}

type SettingsTab = "general" | "security" | "advanced";

export function SettingsView({
  draftScope = "local-preview",
  initialResume,
  uiLanguage,
  outputLanguage,
  dailyLimit,
  hasBYOK,
  configuredProviders,
  authDetails,
}: SettingsViewProps) {
  const { t } = useLanguage();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");

  const resolvedParamTab: SettingsTab =
    tabParam === "advanced" ? "advanced" : tabParam === "security" ? "security" : "general";

  const [activeTab, setActiveTab] = useState<SettingsTab>(resolvedParamTab);
  const [prevParamTab, setPrevParamTab] = useState<SettingsTab>(resolvedParamTab);

  if (prevParamTab !== resolvedParamTab) {
    setPrevParamTab(resolvedParamTab);
    setActiveTab(resolvedParamTab);
  }

  const selectTab = (tab: SettingsTab) => {
    setActiveTab(tab);
    const params = new URLSearchParams(searchParams.toString());
    if (tab === "general") params.delete("tab");
    else params.set("tab", tab);
    const query = params.toString();
    const href = query ? `${pathname}?${query}` : pathname;
    router.replace(href, { scroll: false });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)] gap-8 lg:gap-12 items-start">
      <div
        role="tablist"
        aria-orientation="vertical"
        aria-label={t.settings.title}
        onKeyDown={handleTabListKeyDown}
        className="flex flex-col border-y border-border divide-y divide-border lg:sticky lg:top-24 min-w-0"
      >
        <button
          id="tab-general"
          type="button"
          role="tab"
          aria-selected={activeTab === "general"}
          tabIndex={activeTab === "general" ? 0 : -1}
          aria-controls="panel-general"
          onClick={() => selectTab("general")}
          className={`flex w-full items-center justify-between gap-3 px-3 py-3 min-h-11 text-left text-sm transition-colors cursor-pointer ${
            activeTab === "general"
              ? "bg-accent/55 text-primary font-semibold"
              : "text-muted-foreground font-medium hover:text-foreground hover:bg-secondary/45"
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="leading-snug text-pretty">{t.settings.generalTab}</span>
          </span>
          {activeTab === "general" && (
            <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-hidden="true" />
          )}
        </button>

        <button
          id="tab-security"
          type="button"
          role="tab"
          aria-selected={activeTab === "security"}
          tabIndex={activeTab === "security" ? 0 : -1}
          aria-controls="panel-security"
          onClick={() => selectTab("security")}
          className={`flex w-full items-center justify-between gap-3 px-3 py-3 min-h-11 text-left text-sm transition-colors cursor-pointer ${
            activeTab === "security"
              ? "bg-accent/55 text-primary font-semibold"
              : "text-muted-foreground font-medium hover:text-foreground hover:bg-secondary/45"
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="leading-snug text-pretty">{t.settings.securityTab}</span>
          </span>
          {activeTab === "security" && (
            <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-hidden="true" />
          )}
        </button>

        <button
          id="tab-advanced"
          type="button"
          role="tab"
          aria-selected={activeTab === "advanced"}
          tabIndex={activeTab === "advanced" ? 0 : -1}
          aria-controls="panel-advanced"
          onClick={() => selectTab("advanced")}
          className={`flex w-full items-center justify-between gap-3 px-3 py-3 min-h-11 text-left text-sm transition-colors cursor-pointer ${
            activeTab === "advanced"
              ? "bg-accent/55 text-primary font-semibold"
              : "text-muted-foreground font-medium hover:text-foreground hover:bg-secondary/45"
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="leading-snug text-pretty">{t.settings.advancedTab}</span>
          </span>
          <span className="flex items-center gap-2 shrink-0">
            {configuredProviders.length > 0 && (
              <span className="text-xs font-medium opacity-85 tabular-nums">
                ({configuredProviders.length})
              </span>
            )}
            {activeTab === "advanced" && (
              <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-hidden="true" />
            )}
          </span>
        </button>
      </div>

      <div className="min-w-0 w-full">
        <div
          id="panel-general"
          hidden={activeTab !== "general"}
          role="tabpanel"
          tabIndex={0}
          aria-labelledby="tab-general"
          className={activeTab === "general" ? "space-y-10" : "hidden"}
        >
          <ProfileForm draftScope={draftScope} initialResume={initialResume} outputLanguage={outputLanguage} />

          <div className="border-t border-border pt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-10 items-start">
            <AIUsageForm
              dailyLimit={dailyLimit}
              hasBYOK={hasBYOK}
              onManageKeys={() => selectTab("advanced")}
            />
            <div className="border-t border-border pt-10 md:border-t-0 md:pt-0 lg:border-t lg:pt-10 xl:border-t-0 xl:pt-0">
              <PreferencesForm
                initialUiLanguage={uiLanguage}
                initialOutputLanguage={outputLanguage}
              />
            </div>
          </div>
        </div>
        {activeTab === "security" ? (
          <div id="panel-security" role="tabpanel" tabIndex={0} aria-labelledby="tab-security" className="max-w-3xl">
            <AccountSecurityForm authDetails={authDetails} />
          </div>
        ) : activeTab === "advanced" ? (
          <div id="panel-advanced" role="tabpanel" tabIndex={0} aria-labelledby="tab-advanced" className="max-w-4xl">
            <AdvancedBYOKForm initialConfiguredProviders={configuredProviders} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
