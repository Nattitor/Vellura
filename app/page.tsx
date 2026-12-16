import { createClient } from "@/utils/supabase/server";
import { LandingPage } from "@/components/landing/LandingPage";

export default async function Home() {
  let isSignedIn = false;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    isSignedIn = !!user;
  } catch {
    isSignedIn = false;
  }

  return <LandingPage isSignedIn={isSignedIn} />;
}
