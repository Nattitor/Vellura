"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateProviderKey, updateCustomProvider, updateVertexProvider } from "@/app/actions/profile";
import { useModelCatalog } from "@/components/providers/model-catalog-provider";
import { getModelCatalogCopy } from "@/utils/i18n/model-catalog-copy";
import { normalizeCustomBaseURL } from "@/utils/custom-api-config";
import { VERTEX_LOCATIONS, type VertexAuthMode } from "@/utils/vertex-config";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2, CheckCircle2, Shield, ExternalLink, Trash2, Upload } from "lucide-react";
import { AI_PROVIDERS, AIProviderId, CUSTOM_API_PRESETS, getProviderDescription } from "@/utils/ai-models";
import { useLanguage } from "@/components/providers/language-provider";
import { toast } from "sonner";
import { handleTabListKeyDown } from "@/utils/tab-navigation";

export function AdvancedBYOKForm({
  initialConfiguredProviders = [],
}: {
  initialConfiguredProviders?: string[];
}) {
  const { t, language } = useLanguage();
  const { customConfig, vertexConfig, configuredProviders, refresh } = useModelCatalog();
  const router = useRouter();
  const copy = (key: Parameters<typeof getModelCatalogCopy>[1]) =>
    getModelCatalogCopy(language, key);

  const [keys, setKeys] = useState<Record<string, boolean>>({});
  const isConfigured = (provider: string) =>
    keys[provider] ?? (configuredProviders ?? initialConfiguredProviders).includes(provider);

  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [activeProvider, setActiveProvider] = useState<AIProviderId>("google");
  const [providerToDisconnect, setProviderToDisconnect] = useState<AIProviderId | null>(null);

  // Custom API state
  const [customBaseURLDraft, setCustomBaseURLDraft] = useState<string | null>(null);
  const [customModelIdsDraft, setCustomModelIdsDraft] = useState<string | null>(null);
  const customBaseURL = customBaseURLDraft ?? customConfig?.baseURL ?? "";
  const customModelIds = customModelIdsDraft ?? customConfig?.modelIds.join("\n") ?? "";
  const [customApiKey, setCustomApiKey] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);
  const customConnected = isConfigured("custom");

  // Google Vertex AI state (Express API Key or Service Account JSON)
  const [vertexModeDraft, setVertexModeDraft] = useState<VertexAuthMode | null>(null);
  const [vertexProjectDraft, setVertexProjectDraft] = useState<string | null>(null);
  const [vertexLocationDraft, setVertexLocationDraft] = useState<string | null>(null);
  const [vertexModelIdsDraft, setVertexModelIdsDraft] = useState<string | null>(null);
  const [vertexExpressKey, setVertexExpressKey] = useState("");
  const [vertexServiceAccountJson, setVertexServiceAccountJson] = useState("");
  const [vertexError, setVertexError] = useState<string | null>(null);
  const vertexFileInputRef = useRef<HTMLInputElement>(null);

  const vertexMode: VertexAuthMode = vertexModeDraft ?? vertexConfig?.mode ?? "express";
  const vertexProjectId = vertexProjectDraft ?? vertexConfig?.projectId ?? "";
  const vertexLocation = vertexLocationDraft ?? vertexConfig?.location ?? "global";
  const vertexModelIds = vertexModelIdsDraft ?? vertexConfig?.modelIds.join("\n") ?? "";
  const vertexConnected = isConfigured("vertex");

  const vertexTargetChanged =
    vertexConnected &&
    vertexConfig?.mode === "service_account" &&
    (vertexProjectId.trim().toLowerCase() !== (vertexConfig.projectId ?? "") ||
      vertexLocation.trim().toLowerCase() !== (vertexConfig.location ?? "global"));

  let canonicalCustomURL = "";
  try {
    canonicalCustomURL = normalizeCustomBaseURL(customBaseURL.trim());
  } catch {
    // Validation error shown on submit.
  }
  const urlChanged = !!customConfig?.baseURL && canonicalCustomURL !== customConfig.baseURL;
  const [isPending, startTransition] = useTransition();

  const resolveProviderDescription = (provider: AIProviderId) => {
    switch (provider) {
      case "google":
        return t.settings.providerGoogleDesc;
      case "openai":
        return t.settings.providerOpenAIDesc;
      case "anthropic":
        return t.settings.providerAnthropicDesc;
      case "deepseek":
        return t.settings.providerDeepSeekDesc;
      case "openrouter":
        return t.settings.providerOpenRouterDesc;
      default:
        return getProviderDescription(provider, language);
    }
  };

  const handleSave = (provider: AIProviderId) => {
    const keyVal = (inputs[provider] || "").trim();
    if (!keyVal) return;

    startTransition(async () => {
      const result = await updateProviderKey(provider, keyVal);
      if (result.error) {
        toast.error(result.error);
      } else {
        setKeys((prev) => ({ ...prev, [provider]: true }));
        await refresh(true);
        router.refresh();
        setInputs((prev) => ({ ...prev, [provider]: "" }));
        toast.success(`${AI_PROVIDERS[provider].name}: ${t.settings.providerConnectedToast}`);
      }
    });
  };

  const confirmRemove = () => {
    if (!providerToDisconnect) return;
    const target = providerToDisconnect;

    startTransition(async () => {
      const result = await updateProviderKey(target, "");
      if (result.error) {
        toast.error(result.error);
      } else {
        await refresh(true);
        router.refresh();
        setKeys((prev) => ({ ...prev, [target]: false }));
        if (target === "custom") {
          setCustomBaseURLDraft("");
          setCustomModelIdsDraft("");
          setCustomApiKey("");
          setCustomError(null);
        }
        if (target === "vertex") {
          setVertexModeDraft("express");
          setVertexProjectDraft("");
          setVertexLocationDraft("global");
          setVertexModelIdsDraft("");
          setVertexExpressKey("");
          setVertexServiceAccountJson("");
          setVertexError(null);
        }
        toast.info(`${AI_PROVIDERS[target].name}: ${t.settings.providerDisconnectedToast}`);
      }
      setProviderToDisconnect(null);
    });
  };

  const providerList: AIProviderId[] = [
    "google",
    "vertex",
    "openai",
    "anthropic",
    "openrouter",
    "groq",
    "deepseek",
    "nvidia",
    "mistral",
    "xai",
    "custom",
  ];

  const handleSaveCustom = () => {
    setCustomError(null);
    if (!canonicalCustomURL) {
      setCustomError(copy("customError"));
      return;
    }
    if (!customApiKey.trim() && (!customConnected || urlChanged)) {
      setCustomError(copy("urlChanged"));
      return;
    }
    startTransition(async () => {
      const result = await updateCustomProvider({
        baseURL: canonicalCustomURL,
        apiKey: customApiKey,
        modelIds: customModelIds,
      });
      if (result.error) {
        setCustomError(result.error);
        return;
      }
      setCustomApiKey("");
      setCustomBaseURLDraft(canonicalCustomURL);
      setKeys((prev) => ({ ...prev, custom: true }));
      await refresh(true);
      router.refresh();
      toast.success(copy("customSaved"));
    });
  };

  const handleVertexJsonFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      setVertexServiceAccountJson(text);
      setVertexError(null);
      const parsed = JSON.parse(text) as { project_id?: unknown };
      if (typeof parsed.project_id === "string" && parsed.project_id.trim()) {
        setVertexProjectDraft(parsed.project_id.trim());
      }
    } catch {
      setVertexError("El archivo seleccionado no es un JSON válido.");
    }
  };

  const handleSaveVertex = () => {
    setVertexError(null);
    if (vertexMode === "express") {
      if (!vertexExpressKey.trim() && !(vertexConnected && vertexConfig?.mode === "express")) {
        setVertexError("Ingresa tu API key de Vertex AI Express.");
        return;
      }
    } else {
      const canReuse =
        vertexConnected &&
        vertexConfig?.mode === "service_account" &&
        !vertexTargetChanged;
      if (!vertexServiceAccountJson.trim() && !canReuse) {
        setVertexError(copy("vertexCredsChanged"));
        return;
      }
    }

    startTransition(async () => {
      const result = await updateVertexProvider({
        mode: vertexMode,
        apiKey: vertexMode === "express" ? vertexExpressKey : undefined,
        projectId: vertexMode === "service_account" ? vertexProjectId : undefined,
        location: vertexMode === "service_account" ? vertexLocation : undefined,
        serviceAccountJson: vertexMode === "service_account" ? vertexServiceAccountJson : undefined,
        modelIds: vertexModelIds,
      });
      if (result.error) {
        setVertexError(result.error);
        return;
      }
      setVertexExpressKey("");
      setVertexServiceAccountJson("");
      setKeys((prev) => ({ ...prev, vertex: true }));
      await refresh(true);
      router.refresh();
      toast.success(copy("vertexSaved"));
    });
  };

  const activeDef = AI_PROVIDERS[activeProvider];

  return (
    <div className="w-full flex flex-col space-y-7">
      <div className="space-y-1.5">
        <h2 className="font-serif text-2xl font-normal tracking-[-0.015em] text-foreground text-balance">
          {t.settings.byokIntegrationsTitle}
        </h2>
        <p className="text-sm text-muted-foreground text-pretty">
          {t.settings.byokIntegrationsDesc}
        </p>
      </div>

      <div className="border-y border-border py-3.5 text-xs text-muted-foreground leading-relaxed">
        <strong className="text-foreground font-semibold">{t.settings.byokUnlimitedTitle}</strong>{" "}
        {t.settings.byokUnlimitedDesc}
      </div>

      <div
        role="tablist"
        aria-label={t.settings.byokIntegrationsTitle}
        onKeyDown={handleTabListKeyDown}
        className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5"
      >
        {providerList.map((pId) => {
          const prov = AI_PROVIDERS[pId];
          const isConnected = isConfigured(pId);
          const isSelected = activeProvider === pId;

          return (
            <button
              key={pId}
              id={`provider-tab-${pId}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls="provider-panel"
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveProvider(pId)}
              className={`min-h-11 p-3 rounded-lg border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                isSelected
                  ? "bg-accent border-primary text-accent-foreground"
                  : "bg-card border-border text-foreground hover:bg-secondary/60"
              }`}
            >
              <span className="text-xs font-semibold truncate">{prov.name}</span>
              <span className="text-xs text-muted-foreground mt-1">
                {isConnected ? t.settings.statusActive : t.settings.statusNotConnected}
              </span>
            </button>
          );
        })}
      </div>

      <div
        id="provider-panel"
        role="tabpanel"
        tabIndex={0}
        aria-labelledby={`provider-tab-${activeProvider}`}
        className="border-t border-border pt-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-serif text-xl font-normal text-foreground">{activeDef.name}</h3>
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full border font-medium ${
                  isConfigured(activeProvider)
                    ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-700/30"
                    : "bg-secondary text-secondary-foreground border-border"
                }`}
              >
                {isConfigured(activeProvider)
                  ? t.settings.statusConnected
                  : t.settings.statusOptional}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1 text-pretty">
              {resolveProviderDescription(activeProvider)}
            </p>
          </div>

          {activeDef.helpUrl ? (
            <a
              href={activeDef.helpUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-primary hover:underline flex items-center gap-1.5 min-h-11 shrink-0"
            >
              <span>{t.settings.getKey}</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          ) : (
            <span className="text-xs text-muted-foreground">{t.settings.customEndpointHint}</span>
          )}
        </div>

        {activeProvider === "vertex" ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">{copy("vertexModeLabel")}</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setVertexModeDraft("express");
                    setVertexError(null);
                  }}
                  aria-pressed={vertexMode === "express"}
                  className={`min-h-11 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer text-left ${
                    vertexMode === "express"
                      ? "bg-accent border-primary text-accent-foreground"
                      : "bg-card border-border text-foreground hover:bg-secondary/60"
                  }`}
                >
                  {copy("vertexExpressTab")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVertexModeDraft("service_account");
                    setVertexError(null);
                  }}
                  aria-pressed={vertexMode === "service_account"}
                  className={`min-h-11 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer text-left ${
                    vertexMode === "service_account"
                      ? "bg-accent border-primary text-accent-foreground"
                      : "bg-card border-border text-foreground hover:bg-secondary/60"
                  }`}
                >
                  {copy("vertexServiceAccountTab")}
                </button>
              </div>
              <p className="text-xs text-muted-foreground text-pretty">
                {vertexMode === "express"
                  ? copy("vertexExpressHint")
                  : copy("vertexServiceAccountHint")}
              </p>
            </div>

            {vertexConnected && vertexConfig?.mode === "service_account" && vertexConfig.clientEmail && (
              <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-secondary/60 border border-border text-xs">
                <Shield className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="text-muted-foreground">{copy("vertexConnectedAs")}: </span>
                  <span className="font-mono text-foreground break-all">{vertexConfig.clientEmail}</span>
                </div>
              </div>
            )}

            {vertexMode === "express" ? (
              <div className="space-y-1.5">
                <Label htmlFor="vertex-express-key" className="text-xs font-medium">
                  {copy("vertexExpressTab")}
                </Label>
                <Input
                  id="vertex-express-key"
                  type="password"
                  autoComplete="new-password"
                  value={vertexExpressKey}
                  onChange={(e) => setVertexExpressKey(e.target.value)}
                  placeholder={vertexConnected && vertexConfig?.mode === "express" ? "••••••••" : activeDef.placeholder}
                  className="text-base sm:text-xs h-11 font-mono bg-card"
                  disabled={isPending}
                />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="vertex-project-id" className="text-xs font-medium">
                      {copy("vertexProjectId")}
                    </Label>
                    <Input
                      id="vertex-project-id"
                      type="text"
                      value={vertexProjectId}
                      onChange={(e) => setVertexProjectDraft(e.target.value)}
                      placeholder="my-gcp-project-id"
                      className="font-mono text-base sm:text-xs h-11 bg-card"
                      disabled={isPending}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vertex-location" className="text-xs font-medium">
                      {copy("vertexLocation")}
                    </Label>
                    <select
                      id="vertex-location"
                      value={vertexLocation}
                      onChange={(e) => setVertexLocationDraft(e.target.value)}
                      disabled={isPending}
                      className="w-full h-11 rounded-md border border-input bg-card px-3 text-base sm:text-xs font-mono text-foreground"
                    >
                      {VERTEX_LOCATIONS.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="vertex-sa-json" className="text-xs font-medium">
                      {copy("vertexServiceAccountJson")}
                    </Label>
                    <input
                      ref={vertexFileInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleVertexJsonFile}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isPending}
                      onClick={() => vertexFileInputRef.current?.click()}
                      className="min-h-9 text-xs cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                      <span>{copy("vertexUploadJson")}</span>
                    </Button>
                  </div>
                  <Textarea
                    id="vertex-sa-json"
                    value={vertexServiceAccountJson}
                    onChange={(e) => setVertexServiceAccountJson(e.target.value)}
                    placeholder={
                      vertexConnected && vertexConfig?.mode === "service_account"
                        ? "•••••••••••••••• (stored encrypted)"
                        : copy("vertexServiceAccountPlaceholder")
                    }
                    className="min-h-24 font-mono text-xs bg-card"
                    disabled={isPending}
                  />
                </div>

                {vertexTargetChanged && (
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    {copy("vertexCredsChanged")}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="vertex-model-ids" className="text-xs font-medium">
                {copy("modelIds")}
              </Label>
              <Textarea
                id="vertex-model-ids"
                value={vertexModelIds}
                onChange={(e) => setVertexModelIdsDraft(e.target.value)}
                placeholder="gemini-4-hydrogen, gemini-4-neon"
                className="min-h-20 font-mono text-sm bg-card"
                disabled={isPending}
              />
              <span className="text-xs text-muted-foreground block">
                {copy("vertexModelIdsHint")}
              </span>
            </div>

            {vertexError && (
              <p role="alert" className="text-xs text-destructive-text">
                {vertexError}
              </p>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <Button
                type="button"
                onClick={handleSaveVertex}
                disabled={isPending}
                className="min-h-11 text-xs cursor-pointer"
              >
                {isPending ? (
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 mr-1.5" aria-hidden="true" />
                )}
                <span>{copy("vertexSave")}</span>
              </Button>
              {vertexConnected && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => setProviderToDisconnect("vertex")}
                  className="min-h-11 text-xs text-destructive-text border-destructive/30 hover:bg-destructive/10 cursor-pointer"
                >
                  {copy("vertexDisconnect")}
                </Button>
              )}
            </div>
          </div>
        ) : activeProvider === "custom" ? (
          <div className="space-y-4">
            <p
              role="note"
              className="text-xs text-foreground bg-amber-500/10 border border-amber-700/25 rounded-lg p-3"
            >
              {copy("warning")}
            </p>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground block">
                {copy("customPresetsLabel")}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {CUSTOM_API_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isPending}
                    onClick={() => {
                      setCustomBaseURLDraft(preset.baseURL);
                      if (preset.placeholderModel && !customModelIds.trim()) {
                        setCustomModelIdsDraft(preset.placeholderModel);
                      }
                      setCustomError(null);
                    }}
                    className="min-h-9 px-2.5 py-1 rounded-md border border-border bg-secondary/60 hover:bg-secondary text-xs text-foreground transition-colors cursor-pointer"
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="custom-base-url" className="text-xs font-medium">
                {copy("baseUrl")}
              </Label>
              <Input
                id="custom-base-url"
                type="url"
                value={customBaseURL}
                onChange={(e) => setCustomBaseURLDraft(e.target.value)}
                placeholder="https://api.example.com/v1"
                className="font-mono text-base sm:text-xs h-11 bg-card"
                disabled={isPending}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="custom-model-ids" className="text-xs font-medium">
                {copy("modelIds")}
              </Label>
              <Textarea
                id="custom-model-ids"
                value={customModelIds}
                onChange={(e) => setCustomModelIdsDraft(e.target.value)}
                placeholder="provider/model-1, provider/model-2"
                className="min-h-20 font-mono text-sm bg-card"
                disabled={isPending}
              />
              <span className="text-xs text-muted-foreground block">{copy("modelIdsHint")}</span>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="custom-api-key" className="text-xs font-medium">
                {copy("apiKey")}
              </Label>
              <Input
                id="custom-api-key"
                type="password"
                autoComplete="new-password"
                value={customApiKey}
                onChange={(e) => setCustomApiKey(e.target.value)}
                placeholder={customConnected ? "••••••••" : "sk-..."}
                className="text-base sm:text-xs h-11 font-mono bg-card"
                disabled={isPending}
              />
            </div>

            {urlChanged && (
              <p className="text-xs text-amber-800 dark:text-amber-300">{copy("urlChanged")}</p>
            )}
            {customError && (
              <p role="alert" className="text-xs text-destructive-text">
                {customError}
              </p>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <Button
                type="button"
                onClick={handleSaveCustom}
                disabled={
                  isPending ||
                  !customBaseURL.trim() ||
                  (!customApiKey.trim() && (!customConnected || urlChanged))
                }
                className="min-h-11 text-xs cursor-pointer"
              >
                {isPending ? (
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 mr-1.5" aria-hidden="true" />
                )}
                <span>{copy("saveCustom")}</span>
              </Button>
              {customConnected && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => setProviderToDisconnect("custom")}
                  className="min-h-11 text-xs text-destructive-text border-destructive/30 hover:bg-destructive/10 cursor-pointer"
                >
                  {copy("disconnectCustom")}
                </Button>
              )}
            </div>
          </div>
        ) : isConfigured(activeProvider) ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between py-4 border-y border-border">
            <div className="flex items-center gap-3">
              <Shield className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              <div>
                <p className="text-xs font-mono text-foreground">••••••••••••••••••••••••</p>
                <p className="text-xs text-muted-foreground">{t.settings.keyStoredSecurely}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setProviderToDisconnect(activeProvider)}
              disabled={isPending}
              className="min-h-11 px-4 text-xs text-destructive-text border-destructive/30 bg-card hover:bg-destructive/10 cursor-pointer w-full sm:w-auto justify-center"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
              <span>{t.settings.disconnectBtn}</span>
            </Button>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="byok-provider-input" className="text-xs font-medium">
              {activeDef.name} — {copy("apiKey")}
            </Label>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <Input
                id="byok-provider-input"
                type="password"
                value={inputs[activeProvider] || ""}
                onChange={(e) =>
                  setInputs((prev) => ({ ...prev, [activeProvider]: e.target.value }))
                }
                placeholder={activeDef.placeholder}
                className="text-base sm:text-xs h-11 font-mono flex-1 bg-card"
                disabled={isPending}
              />
              <Button
                type="button"
                onClick={() => handleSave(activeProvider)}
                disabled={isPending || !(inputs[activeProvider] || "").trim()}
                className="min-h-11 px-4 text-xs font-medium shrink-0 cursor-pointer"
              >
                {isPending ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                )}
                <span>{t.settings.saveKeyBtn}</span>
              </Button>
            </div>
          </div>
        )}
      </div>

      <Dialog
        open={!!providerToDisconnect}
        onOpenChange={(open) => !open && setProviderToDisconnect(null)}
      >
        <DialogContent className="bg-card border border-border text-card-foreground w-[calc(100vw-2rem)] sm:max-w-md p-6 rounded-xl">
          <DialogHeader className="space-y-2">
            <DialogTitle className="font-serif text-xl font-semibold text-foreground">
              {t.settings.confirmDisconnectTitle}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed text-pretty">
              {t.settings.confirmDisconnectDesc}
            </DialogDescription>
          </DialogHeader>

          {providerToDisconnect && (
            <div className="p-3 bg-secondary/60 rounded-lg border border-border text-xs font-medium text-foreground">
              {AI_PROVIDERS[providerToDisconnect].name}
            </div>
          )}

          <DialogFooter className="flex flex-row gap-2 pt-2 sm:justify-end bg-transparent border-0 p-0 m-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setProviderToDisconnect(null)}
              disabled={isPending}
              className="flex-1 min-h-11 text-xs cursor-pointer"
            >
              {t.history.cancelDeleteBtn}
            </Button>
            <Button
              type="button"
              onClick={confirmRemove}
              disabled={isPending}
              className="flex-1 min-h-11 bg-destructive hover:bg-destructive/90 text-destructive-foreground text-xs font-semibold cursor-pointer"
            >
              {t.settings.disconnectBtn}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
