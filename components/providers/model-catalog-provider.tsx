"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AI_MODELS, type AIModelDefinition, type AIProviderId } from "@/utils/ai-models";
import type { ProviderCatalogStatus } from "@/utils/model-discovery";
import type { PublicVertexConfig } from "@/utils/vertex-config";

type CatalogValue = {
  models: AIModelDefinition[];
  providerStatus: Partial<Record<AIProviderId, ProviderCatalogStatus>>;
  configuredProviders: string[] | undefined;
  customConfig: { baseURL: string; modelIds: string[] } | null;
  vertexConfig: PublicVertexConfig | null;
  isRefreshing: boolean;
  error: string | null;
  refresh: (force?: boolean) => Promise<void>;
};

const fallback: CatalogValue = {
  models: AI_MODELS,
  providerStatus: {},
  configuredProviders: undefined,
  customConfig: null,
  vertexConfig: null,
  isRefreshing: false,
  error: null,
  refresh: async () => undefined,
};
const ModelCatalogContext = createContext<CatalogValue>(fallback);

export function ModelCatalogProvider({ children }: { children: ReactNode }) {
  const [catalog, setCatalog] = useState<Omit<CatalogValue, "refresh" | "isRefreshing" | "error">>(fallback);
  const [isRefreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<Promise<void> | null>(null);
  const lastRequest = useRef(0);
  const refresh = useCallback(async (force = false) => {
    // A save followed by refresh(true) must not reuse an older in-flight configuration.
    if (pending.current) {
      await pending.current;
      if (!force) return;
    }
    setRefreshing(true);
    lastRequest.current = Date.now();
    const task = (async () => {
      try {
        const response = await fetch(`/api/models${force ? "?refresh=1" : ""}`, { cache: "no-store" });
        if (!response.ok) throw new Error("catalog-unavailable");
        const data = await response.json();
        if (!Array.isArray(data.models) || !data.providers || !Array.isArray(data.configuredProviders)) throw new Error("invalid-catalog");
        setCatalog({
          models: data.models,
          providerStatus: data.providers,
          configuredProviders: data.configuredProviders,
          customConfig: data.custom ?? null,
          vertexConfig: data.vertex ?? null,
        });
        setError(null);
      } catch {
        // Keep the last visible list; consumers translate this stable error code.
        setError("catalog-unavailable");
      } finally { setRefreshing(false); }
    })();
    pending.current = task;
    try { await task; } finally { if (pending.current === task) pending.current = null; }
  }, []);

  useEffect(() => {
    void refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastRequest.current >= 60_000) void refresh();
    };
    const timer = window.setInterval(onVisible, 15 * 60_000);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return <ModelCatalogContext.Provider value={{ ...catalog, isRefreshing, error, refresh }}>{children}</ModelCatalogContext.Provider>;
}

// Static/no-network fallback is intentional for isolated UI previews outside the dashboard layout.
export function useModelCatalog() { return useContext(ModelCatalogContext); }
