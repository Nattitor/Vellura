import { Suspense } from "react";
import { AuthIntro } from "@/components/auth/AuthIntro";
import { AuthForm } from "@/components/auth/AuthForm";
import { AuthHeader } from "@/components/auth/AuthHeader";

export default function LoginPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <AuthHeader />

      <main className="flex-1 mx-auto w-full max-w-6xl grid grid-cols-1 md:grid-cols-12 items-center gap-8 px-4 py-6 md:py-10 sm:px-6 lg:gap-12">
        <section className="order-2 md:order-1 md:col-span-6 flex items-center justify-center md:justify-start">
          <AuthIntro />
        </section>
        <section className="order-1 md:order-2 md:col-span-6 flex items-center justify-center md:justify-end">
          <div className="editorial-surface w-full max-w-md p-6 sm:p-8">
            <Suspense fallback={<div aria-busy="true" className="h-96 rounded-lg bg-muted/50" />}>
              <AuthForm />
            </Suspense>
          </div>
        </section>
      </main>
    </div>
  );
}
