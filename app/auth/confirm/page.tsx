import { createClient } from "@/utils/supabase/server";
import { AuthHeader } from "@/components/auth/AuthHeader";
import { ConfirmAccountCard } from "@/components/auth/ConfirmAccountCard";

export const dynamic = "force-dynamic";

interface ConfirmPageProps {
  searchParams: Promise<{
    token_hash?: string | string[];
    type?: string | string[];
    code?: string | string[];
  }>;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0];
  return undefined;
}

export default async function ConfirmAccountPage({ searchParams }: ConfirmPageProps) {
  const params = await searchParams;
  const tokenHash = firstParam(params.token_hash);
  const type = firstParam(params.type);
  const code = firstParam(params.code);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <AuthHeader />

      <main className="flex-1 mx-auto w-full max-w-md flex items-center justify-center px-4 py-10 sm:px-6">
        <section className="editorial-surface w-full p-6 sm:p-8">
          <ConfirmAccountCard
            tokenHash={tokenHash}
            type={type}
            code={code}
            initialActiveSession={Boolean(user)}
            initialActiveEmail={user?.email ?? null}
          />
        </section>
      </main>
    </div>
  );
}
