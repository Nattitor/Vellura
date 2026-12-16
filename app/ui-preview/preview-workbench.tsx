"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { GenerateWorkspace } from "@/components/dashboard/GenerateWorkspace";
import HistoryList from "@/app/dashboard/history/HistoryList";
import { SettingsHeader } from "@/components/dashboard/SettingsHeader";
import { SettingsView } from "@/components/dashboard/SettingsView";
import { Topbar } from "@/components/dashboard/Topbar";
import { BottomNav } from "@/components/dashboard/BottomNav";
import { LanguageProvider, useLanguage } from "@/components/providers/language-provider";
import { AvatarProvider } from "@/components/providers/avatar-provider";
import { QuotaProvider } from "@/components/providers/quota-provider";
import { ModelCatalogProvider } from "@/components/providers/model-catalog-provider";

const SCREENS = [
  ["workspace", "Generador"],
  ["history", "Historial"],
  ["history-empty", "Historial vacío"],
  ["settings", "Ajustes"],
  ["settings-empty", "Perfil vacío"],
] as const;

const PREVIEW_DRAFT_SCOPE = "local-preview-not-an-account";
const PREVIEW_WORKSPACE_HREF = "/ui-preview?frame=1&screen=workspace";

const RESUME = "Perfil ficticio de prueba. Profesional de desarrollo frontend con cinco años de experiencia en React, TypeScript y accesibilidad. Colaboración con equipos de diseño y producto, pruebas de interfaces y mejora de rendimiento web.";
const LETTER = "Estimada persona responsable de selección:\n\nMe gustaría presentar mi candidatura al puesto de desarrollo frontend. Mi experiencia con React y TypeScript me ha permitido convertir necesidades de producto en interfaces claras y accesibles.\n\nEn mi trabajo reciente he colaborado con diseño y producto para mejorar la navegación y reducir errores en formularios. Me interesa aportar esa atención al detalle a su equipo y conocer los retos del puesto.\n\nGracias por considerar mi candidatura. Quedo a su disposición para conversar.\n\nAtentamente,\nCandidatura de ejemplo";
const DOCUMENTS = Array.from({ length: 8 }, (_, i) => ({
  id: `fixture-${i + 1}`,
  user_id: PREVIEW_DRAFT_SCOPE,
  company_name: i % 2 === 0 ? "Estudio Norte" : "Nodo Digital",
  job_description: `Empresa: ${i % 2 === 0 ? "Estudio Norte" : "Nodo Digital"}. Puesto: ${i % 2 === 0 ? "Frontend Developer" : "Product Engineer"}. Buscamos experiencia con React, TypeScript y accesibilidad.`,
  generated_content: LETTER,
  ai_model_used: i % 2 === 0 ? "qwen/qwen3-8-27b" : "openai/gpt-oss-120b",
  created_at: `2026-06-${String(20 - i).padStart(2, "0")}T12:00:00.000Z`,
}));

export function PreviewWorkbench({ screen = "workspace", width = 1280 }: { screen?: string; width?: number }) {
  const selectedScreen = SCREENS.some(([value]) => value === screen) ? screen : "workspace";
  const selectedWidth = [320, 390, 768, 1280].includes(width) ? width : 1280;

  return (
    <div className="min-h-screen bg-zinc-900 text-zinc-100">
      <form action="/ui-preview" method="get" className="flex flex-wrap items-center gap-4 border-b border-white/15 px-4 py-3 text-sm">
        <div>
          <h1 className="font-semibold">Vista previa local · Vellura</h1>
          <p className="text-xs text-zinc-400">Datos ficticios. Sin sesión, generación ni guardado. No disponible en producción.</p>
        </div>
        <label className="flex items-center gap-2">
          Pantalla
          <select name="screen" aria-label="Pantalla de vista previa" defaultValue={selectedScreen} className="rounded border border-zinc-600 bg-zinc-950 p-2">
            {SCREENS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Ancho
          <select name="width" aria-label="Ancho de vista previa" defaultValue={selectedWidth} className="rounded border border-zinc-600 bg-zinc-950 p-2">
            {[320, 390, 768, 1280].map((value) => <option key={value} value={value}>{value} px</option>)}
          </select>
        </label>
        <button type="submit" className="min-h-11 rounded border border-zinc-600 px-3">Aplicar vista / reiniciar</button>
        <a href="/login" className="underline underline-offset-4">Acceso real</a>
      </form>
      <div className="overflow-x-auto p-4">
        <iframe
          key={`${selectedScreen}-${selectedWidth}`}
          title={`Vellura · ${selectedScreen} · ${selectedWidth} píxeles`}
          src={`/ui-preview?frame=1&screen=${selectedScreen}`}
          style={{ width: selectedWidth, height: 900, boxSizing: "content-box", border: "1px solid #3f3f46", display: "block", margin: "0 auto" }}
        />
      </div>
    </div>
  );
}

// A conservative, development-only interaction guard: local form state, dialogs,
// filtering, copying and PDF export work; mutation buttons and uploads do not.
// This is not an auth boundary. Existing server/API authorization remains intact.
function PreviewContent({ screen }: { screen: string }) {
  const router = useRouter();
  const { t } = useLanguage();
  const isHistory = screen.startsWith("history");
  const isSettings = screen.startsWith("settings");
  const activePath = isHistory ? "/dashboard/history" : isSettings ? "/dashboard/settings" : "/dashboard";

  useEffect(() => {
    const block = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      toast.info("Vista previa: esta acción no envía ni guarda datos.");
    };
    const click = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest("a");
      if (link) {
        const url = new URL(link.href, location.href);
        const path = url.pathname;
        if (path === "/ui-preview" && url.searchParams.get("frame") === "1") {
          event.preventDefault();
          event.stopImmediatePropagation();
          router.push(`${url.pathname}${url.search}`);
          return;
        }
        const next = path.startsWith("/dashboard/history") ? "history" : path.startsWith("/dashboard/settings") ? "settings" : path === "/dashboard" ? "workspace" : null;
        if (next) {
          event.preventDefault();
          event.stopImmediatePropagation();
          router.push(`/ui-preview?frame=1&screen=${next}`);
        } else {
          block(event);
        }
        return;
      }
      if (event.target.closest('input[type="file"]')) return block(event);
      const button = event.target.closest("button");
      if (!button || button.closest("nextjs-portal")) return;
      if (button.closest("header")) return block(event);
      const label = button.textContent?.trim() || "";
      if (isSettings) {
        if (button.matches('[data-slot="select-trigger"], [role="option"], [data-slot="select-item"], [role="tab"], [role="radio"]')) return;
        return block(event);
      }
      if (isHistory) {
        if (button.querySelector("svg.lucide-trash2, svg.lucide-trash-2")) return block(event);
        return;
      }
      if (label === t.workspace.btnGenerate || label === t.workspace.retryGenerationBtn) block(event);
    };
    const submit = (event: Event) => block(event);
    const drop = (event: Event) => block(event);
    document.addEventListener("click", click, true);
    document.addEventListener("submit", submit, true);
    document.addEventListener("drop", drop, true);
    return () => {
      document.removeEventListener("click", click, true);
      document.removeEventListener("submit", submit, true);
      document.removeEventListener("drop", drop, true);
    };
  }, [isHistory, isSettings, router, t]);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <Topbar userEmail="preview@example.test" activePath={activePath} />
      <main className="flex-1 flex flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
        {isHistory ? (
          <div className="flex-1 overflow-y-auto bg-background px-4 py-6 sm:px-6 sm:py-8">
            <div className="max-w-6xl mx-auto">
              <HistoryList
                key={screen}
                initialDocuments={screen === "history-empty" ? [] : DOCUMENTS}
                draftScope={PREVIEW_DRAFT_SCOPE}
                workspaceHref={PREVIEW_WORKSPACE_HREF}
              />
            </div>
          </div>
        ) : isSettings ? (
          <div className="mx-auto px-4 py-6 sm:px-6 sm:py-8 max-w-6xl w-full">
            <SettingsHeader completionPercentage={screen === "settings-empty" ? 0 : 85} />
            <SettingsView
              initialResume={screen === "settings-empty" ? "" : RESUME}
              uiLanguage="Spanish"
              outputLanguage="Spanish"
              dailyLimit={5}
              hasBYOK={false}
              configuredProviders={[]}
            />
          </div>
        ) : (
          <div className="flex-1 w-full bg-background px-4 py-6 sm:px-6 sm:py-8">
            <GenerateWorkspace draftScope={PREVIEW_DRAFT_SCOPE} hasResume />
          </div>
        )}
      </main>
      <BottomNav activePath={activePath} />
    </div>
  );
}

export function PreviewScreen({ screen }: { screen: string }) {
  return (
    <LanguageProvider initialLanguage="Spanish" initialOutputLanguage="Spanish">
      <AvatarProvider>
        <QuotaProvider initialLimit={5}>
          <ModelCatalogProvider>
            <PreviewContent screen={screen} />
          </ModelCatalogProvider>
        </QuotaProvider>
      </AvatarProvider>
    </LanguageProvider>
  );
}
