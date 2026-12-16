import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { Topbar } from "@/components/dashboard/Topbar";
import { BottomNav } from "@/components/dashboard/BottomNav";
import { OnboardingWizard } from "@/components/dashboard/OnboardingWizard";
import { LanguageProvider } from "@/components/providers/language-provider";
import { AvatarProvider } from "@/components/providers/avatar-provider";
import { QuotaProvider } from "@/components/providers/quota-provider";
import { ModelCatalogProvider } from "@/components/providers/model-catalog-provider";
import { LanguageType } from "@/utils/i18n/dictionaries";
import { normalizeOutputLanguage } from "@/utils/i18n/normalize-language";
import { getEffectiveDailyLimit } from "@/utils/limits";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  const initialLang = normalizeOutputLanguage(profile?.ui_language, "Spanish") as LanguageType;
  const initialOutputLang = normalizeOutputLanguage(
    profile?.output_language,
    initialLang
  );
  const effectiveLimit = getEffectiveDailyLimit(profile);

  const cloudAvatar =
    (profile as { avatar_url?: string | null } | null)?.avatar_url ||
    user.user_metadata?.avatar_url ||
    user.user_metadata?.picture ||
    null;

  const hasCompletedOnboarding = Boolean(
    (profile as { has_completed_onboarding?: boolean | null } | null)?.has_completed_onboarding
  );

  return (
    <LanguageProvider initialLanguage={initialLang} initialOutputLanguage={initialOutputLang}>
      <AvatarProvider key={`avatar-${user.id}`} initialAvatar={cloudAvatar}>
        <QuotaProvider key={`quota-${user.id}`} initialLimit={effectiveLimit}>
          <ModelCatalogProvider>
            <div className="min-h-screen bg-background text-foreground flex flex-col">
              <Topbar userEmail={user.email || "User"} />
              <OnboardingWizard
                userEmail={user.email || ""}
                initialResume={profile?.resume_text || ""}
                initialOutputLang={initialOutputLang}
                hasCompletedOnboarding={hasCompletedOnboarding}
              />
              <main className="flex-1 flex flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
                {children}
              </main>
              <BottomNav />
            </div>
          </ModelCatalogProvider>
        </QuotaProvider>
      </AvatarProvider>
    </LanguageProvider>
  );
}
