import { getProfile } from "@/app/actions/profile";
import { getUserAuthDetails } from "@/app/actions/auth";
import { SettingsView } from "@/components/dashboard/SettingsView";
import { redirect } from "next/navigation";
import { SettingsHeader } from "@/components/dashboard/SettingsHeader";
import { getEffectiveDailyLimit } from "@/utils/limits";
import { normalizeOutputLanguage } from "@/utils/i18n/normalize-language";
import { hasResumeContent } from "@/utils/resume-presence";

export default async function SettingsPage() {
  const { data: profile, error } = await getProfile();

  if (error === "Not authenticated") {
    redirect("/login");
  }

  const authDetails = await getUserAuthDetails();
  const configuredProviders = profile?.configuredProviders ?? [];

  const hasResume = hasResumeContent(profile?.resume_text);
  const hasPreferences = !!profile?.ui_language || !!profile?.output_language;
  const completionPercentage =
    (hasResume ? 75 : 0) +
    (hasPreferences ? 25 : 0);

  const effectiveLimit = getEffectiveDailyLimit(profile);
  const uiLanguage = normalizeOutputLanguage(profile?.ui_language, "Spanish");
  const outputLanguage = normalizeOutputLanguage(profile?.output_language, uiLanguage);

  return (
    <div className="mx-auto px-4 py-6 sm:px-6 sm:py-8 max-w-6xl w-full">
      <SettingsHeader completionPercentage={completionPercentage} />

      <SettingsView
        draftScope={authDetails?.id}
        initialResume={profile?.resume_text || ""}
        uiLanguage={uiLanguage}
        outputLanguage={outputLanguage}
        dailyLimit={effectiveLimit}
        hasBYOK={configuredProviders.length > 0}
        configuredProviders={configuredProviders}
        authDetails={authDetails}
      />
    </div>
  );
}
