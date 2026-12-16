import { createClient } from "@/utils/supabase/server";
import { GenerateWorkspace } from "@/components/dashboard/GenerateWorkspace";
import { getConfiguredProviders } from "@/utils/byok";
import { hasResumeContent } from "@/utils/resume-presence";

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let profile: { byok_key?: string | null; resume_text?: string | null } | null = null;

  if (user) {
    const { data } = await supabase
      .from("profiles")
      .select("byok_key, resume_text")
      .eq("id", user.id)
      .single();

    profile = data;
  }

  const configuredProviders = getConfiguredProviders(profile?.byok_key);
  const hasResume = hasResumeContent(profile?.resume_text);

  return (
    <div className="flex-1 w-full px-4 py-6 sm:px-6 sm:py-8">
      <GenerateWorkspace
        draftScope={user?.id}
        configuredProviders={configuredProviders}
        hasResume={hasResume}
      />
    </div>
  );
}
