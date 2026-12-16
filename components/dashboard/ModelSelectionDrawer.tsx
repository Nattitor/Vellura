"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Search,
  Check,
  Key,
  KeyRound,
  ShieldCheck,
  ArrowRight,
  SlidersHorizontal,
} from "lucide-react";
import {
  AI_PROVIDERS,
  AIProviderId,
  AIModelDefinition,
  DEFAULT_SPEED_MODEL,
  DEFAULT_STANDARD_PROVIDER,
  getModelDescription,
} from "@/utils/ai-models";
import { useLanguage } from "@/components/providers/language-provider";
import { useModelCatalog } from "@/components/providers/model-catalog-provider";
import { getModelCatalogCopy } from "@/utils/i18n/model-catalog-copy";
import { languageTypeToBcp47 } from "@/utils/i18n/bcp47";

interface ModelSelectionDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedModel: string;
  selectedProvider: AIProviderId;
  temperature: number;
  customDirectives: string;
  configuredProviders?: string[];
  onApply: (params: {
    modelId: string;
    providerId: AIProviderId;
    temperature: number;
    customDirectives: string;
    isExpert: boolean;
  }) => void;
}

export function ModelSelectionDrawer({
  open,
  onOpenChange,
  selectedModel,
  selectedProvider,
  temperature: initialTemp,
  customDirectives: initialDirectives,
  configuredProviders = [],
  onApply,
}: ModelSelectionDrawerProps) {
  const { t, language } = useLanguage();
  const {
    models,
    configuredProviders: catalogConfiguredProviders,
    providerStatus,
    isRefreshing,
    refresh,
  } = useModelCatalog();
  const configuredProviderIds = catalogConfiguredProviders ?? configuredProviders;
  const copy = (key: Parameters<typeof getModelCatalogCopy>[1]) =>
    getModelCatalogCopy(language, key);
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<"models" | "parameters">("models");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [limitFilterKey, setLimitFilterKey] = useState("");
  const [currentModel, setCurrentModel] = useState(selectedModel);
  const [currentProvider, setCurrentProvider] = useState<AIProviderId>(selectedProvider);
  const [temp, setTemp] = useState(initialTemp);
  const [directives, setDirectives] = useState(initialDirectives);
  const [showBYOKWarning, setShowBYOKWarning] = useState(false);

  const pillsRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const handleOpenState = (newOpen: boolean) => {
    if (newOpen) {
      setCurrentModel(selectedModel);
      setCurrentProvider(selectedProvider);
      setTemp(initialTemp);
      setDirectives(initialDirectives);
      setActiveTab("models");
      if (headerRef.current) headerRef.current.dataset.compact = "false";
    }
    onOpenChange(newOpen);
  };

  const filterKey = `${activeFilter}:${searchQuery}`;
  const visibleCount = limitFilterKey === filterKey ? visibleLimit : 60;
  const handleShowMore = () => {
    const nextLimit = limitFilterKey === filterKey ? visibleLimit + 60 : 120;
    setLimitFilterKey(filterKey);
    setVisibleLimit(nextLimit);
  };

  const filteredModels = useMemo(() => {
    return models.filter((m) => {
      if (activeFilter !== "all" && m.provider !== activeFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          m.name.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q) ||
          (m.description || "").toLowerCase().includes(q) ||
          (m.badge && m.badge.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [activeFilter, searchQuery, models]);

  useEffect(() => {
    const el = pillsRef.current?.querySelector('[data-active="true"]');
    if (el) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({
        behavior: reduce ? "auto" : "smooth",
        inline: "center",
        block: "nearest",
      });
    }
  }, [activeFilter]);

  useEffect(() => {
    if (!open) return;
    const header = headerRef.current;
    const sentinel = sentinelRef.current;
    if (!header || !sentinel) return;
    header.dataset.compact = "false";
    const io = new IntersectionObserver(
      ([entry]) => {
        header.dataset.compact = entry.isIntersecting ? "false" : "true";
      },
      { root: scrollRef.current, rootMargin: "-24px 0px 0px 0px", threshold: 0 }
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [open]);

  const handleSelectModel = (model: AIModelDefinition) => {
    setCurrentModel(model.id);
    setCurrentProvider(model.provider);
  };

  const commitApply = (
    modelId: string,
    providerId: AIProviderId,
    tVal: number,
    dVal: string,
    expert: boolean
  ) => {
    onApply({
      modelId,
      providerId,
      temperature: tVal,
      customDirectives: dVal,
      isExpert: expert,
    });
    onOpenChange(false);
  };

  const handleApplyClick = () => {
    const selectedObj = models.find(
      (m) => m.id === currentModel && m.provider === currentProvider
    );
    if (!selectedObj) return;
    const requiresKey = !(selectedObj.platformAvailable ?? selectedObj.isFree);
    const hasKey = configuredProviderIds.includes(currentProvider);

    if (requiresKey && !hasKey) {
      setShowBYOKWarning(true);
      return;
    }

    commitApply(currentModel, currentProvider, temp, directives, true);
  };

  const handleResetToStandard = () => {
    commitApply(DEFAULT_SPEED_MODEL, DEFAULT_STANDARD_PROVIDER, 0.7, "", false);
  };

  const handleSelectFreeAndApply = () => {
    setShowBYOKWarning(false);
    commitApply(DEFAULT_SPEED_MODEL, DEFAULT_STANDARD_PROVIDER, 0.7, "", false);
  };

  const handleGoToSettings = () => {
    setShowBYOKWarning(false);
    onOpenChange(false);
    router.push("/dashboard/settings?tab=advanced");
  };

  const providerList = Array.from(new Set(models.map((m) => m.provider)))
    .map((id) => AI_PROVIDERS[id])
    .filter((provider): provider is NonNullable<typeof provider> => Boolean(provider));

  const selectedModelObj = models.find(
    (m) => m.id === currentModel && m.provider === currentProvider
  );
  const selectedRequiresKey =
    !!selectedModelObj && !(selectedModelObj.platformAvailable ?? selectedModelObj.isFree);
  const selectedMissingKey =
    selectedRequiresKey && !configuredProviderIds.includes(currentProvider);

  const firstUpdatedAt = Object.values(providerStatus).find((s) => s?.updatedAt)?.updatedAt;

  return (
    <>
      <Sheet open={open} onOpenChange={handleOpenState}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-xl md:max-w-2xl p-0 flex flex-col h-full overflow-hidden"
        >
          <div
            ref={headerRef}
            data-compact="false"
            className="group border-b border-border shrink-0 p-4 sm:p-6 space-y-4 data-[compact=true]:p-3 data-[compact=true]:space-y-2.5 pr-14"
          >
            <SheetHeader className="space-y-1">
              <SheetTitle className="font-serif font-semibold text-foreground flex items-center gap-2 text-xl group-data-[compact=true]:text-base">
                <SlidersHorizontal className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                <span>{t.workspace.expertModalTitle}</span>
              </SheetTitle>
              <div className="max-h-14 overflow-hidden group-data-[compact=true]:max-h-0 group-data-[compact=true]:opacity-0 transition-opacity duration-150">
                <SheetDescription className="text-xs text-muted-foreground text-pretty">
                  {t.workspace.expertModalDesc}
                </SheetDescription>
              </div>
            </SheetHeader>

            <div
              role="tablist"
              aria-label={t.workspace.expertModalTitle}
              className="grid grid-cols-2 items-center gap-2 border-b border-border pb-3"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "models"}
                onClick={() => setActiveTab("models")}
                className={`min-h-11 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === "models"
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
                }`}
              >
                <span className="tabular-nums">
                  {t.workspace.drawerTabsModels} ({models.length})
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "parameters"}
                onClick={() => setActiveTab("parameters")}
                className={`min-h-11 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === "parameters"
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
                }`}
              >
                <span>{t.workspace.drawerTabsParams}</span>
                <span className="text-xs opacity-85 tabular-nums">T: {temp}</span>
              </button>
            </div>

            {activeTab === "models" && (
              <>
                <div
                  className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
                  role="status"
                  aria-live="polite"
                >
                  <span>
                    {isRefreshing
                      ? copy("refreshing")
                      : Object.values(providerStatus).some((s) => s?.source === "stale")
                        ? copy("stale")
                        : models.some((m) => providerStatus[m.provider]?.source === "live")
                          ? copy("live")
                          : Object.values(providerStatus).some((s) => s?.source === "unconfigured")
                            ? copy("unconfigured")
                            : copy("fallback")}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void refresh(true)}
                    disabled={isRefreshing}
                    aria-label={copy("refresh")}
                    className="min-h-9 px-2.5 text-xs cursor-pointer"
                  >
                    {isRefreshing ? copy("refreshing") : copy("refresh")}
                  </Button>
                  {firstUpdatedAt && (
                    <span className="tabular-nums">
                      {copy("updated")}:{" "}
                      {new Intl.DateTimeFormat(languageTypeToBcp47(language)).format(new Date(firstUpdatedAt))}
                    </span>
                  )}
                </div>

                <div className="space-y-2.5">
                  <div className="relative">
                    <Search
                      className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                      aria-hidden="true"
                    />
                    <Input
                      type="text"
                      aria-label={t.workspace.searchModelsPlaceholder}
                      placeholder={t.workspace.searchModelsPlaceholder}
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setVisibleLimit(60);
                        setLimitFilterKey(`${activeFilter}:${e.target.value}`);
                      }}
                      className="pl-10 h-11 text-base sm:text-xs"
                    />
                  </div>

                  <div
                    ref={pillsRef}
                    className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto sm:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveFilter("all");
                        setVisibleLimit(60);
                        setLimitFilterKey(`all:${searchQuery}`);
                      }}
                      data-active={activeFilter === "all" ? "true" : undefined}
                      className={`inline-flex items-center min-h-11 sm:min-h-9 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        activeFilter === "all"
                          ? "bg-primary text-primary-foreground"
                          : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
                      }`}
                    >
                      {t.workspace.filterAll} ({models.length})
                    </button>

                    {providerList.map((p) => {
                      const count = models.filter((m) => m.provider === p.id).length;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setActiveFilter(p.id);
                            setVisibleLimit(60);
                            setLimitFilterKey(`${p.id}:${searchQuery}`);
                          }}
                          data-active={activeFilter === p.id ? "true" : undefined}
                          className={`inline-flex items-center min-h-11 sm:min-h-9 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors gap-1.5 cursor-pointer ${
                            activeFilter === p.id
                              ? "bg-primary text-primary-foreground"
                              : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
                          }`}
                        >
                          <span>{p.name}</span>
                          <span className="text-xs opacity-80 tabular-nums">({count})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
            <div ref={sentinelRef} aria-hidden className="h-px w-full shrink-0" />
            {activeTab === "models" ? (
              <div className="space-y-3 pb-4">
                {selectedMissingKey && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-700/30 flex flex-wrap items-center justify-between gap-3 text-xs text-foreground"
                  >
                    <span>{copy("requiresKey")}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleGoToSettings}
                      className="min-h-9 text-xs cursor-pointer"
                    >
                      {t.workspace.goToSettingsBtn}
                    </Button>
                  </div>
                )}

                {!selectedModelObj && (
                  <p
                    role="alert"
                    className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-700/30 text-xs text-foreground"
                  >
                    {copy("unavailable")}
                  </p>
                )}

                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-secondary/60 border border-border text-xs text-muted-foreground leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="text-pretty">{t.workspace.freeModelPrivacyNotice}</span>
                </div>

                <div
                  role="radiogroup"
                  aria-label={t.workspace.drawerTabsModels}
                  className="grid grid-cols-1 gap-2.5"
                >
                  {filteredModels.slice(0, visibleCount).map((m) => {
                    const isSelected =
                      currentModel === m.id && currentProvider === m.provider;
                    const requiresKey = !(m.platformAvailable ?? m.isFree);
                    const hasKey = configuredProviderIds.includes(m.provider);

                    return (
                      <button
                        key={`${m.provider}:${m.id}`}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => handleSelectModel(m)}
                        className={`w-full text-left p-4 rounded-lg border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                          isSelected
                            ? "bg-accent border-primary ring-1 ring-primary"
                            : "bg-card border-border hover:bg-secondary/50"
                        }`}
                      >
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-foreground">
                              {m.name}
                            </span>

                            {requiresKey ? (
                              <span
                                className={`text-xs font-medium px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${
                                  hasKey
                                    ? "bg-emerald-500/10 border-emerald-700/30 text-emerald-800 dark:text-emerald-300"
                                    : "bg-amber-500/10 border-amber-700/30 text-amber-800 dark:text-amber-300"
                                }`}
                              >
                                <Key className="w-3 h-3" aria-hidden="true" />
                                <span>
                                  {hasKey
                                    ? t.workspace.keyConnectedBadge
                                    : t.workspace.keyRequiredBadge}
                                </span>
                              </span>
                            ) : (
                              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-secondary border border-border text-secondary-foreground">
                                {m.isFree ? t.workspace.freeTierBadge : copy("included")}
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2 text-pretty">
                            {m.description || getModelDescription(m.id, language)}
                          </p>

                          <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono min-w-0">
                            <span className="truncate">{m.id}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-sans shrink-0">
                              {AI_PROVIDERS[m.provider]?.name || m.provider}
                            </span>
                          </div>
                        </div>

                        <span
                          aria-hidden="true"
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border mt-0.5 ${
                            isSelected
                              ? "bg-primary border-primary text-primary-foreground"
                              : "border-border text-transparent"
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    );
                  })}

                  {filteredModels.length > visibleCount && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleShowMore}
                      className="w-full min-h-11 text-xs cursor-pointer"
                    >
                      {copy("showMore")} ({filteredModels.length - visibleCount})
                    </Button>
                  )}

                  {filteredModels.length === 0 && (
                    <div className="py-14 text-center space-y-2">
                      <Search className="w-7 h-7 text-muted-foreground mx-auto" aria-hidden="true" />
                      <p className="text-sm text-muted-foreground">
                        {t.workspace.noModelsFound}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          setActiveFilter("all");
                        }}
                        className="text-xs font-medium text-primary hover:underline cursor-pointer min-h-9 px-2"
                      >
                        {t.workspace.filterAll}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="p-4 rounded-lg bg-secondary/50 border border-border space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">
                    {t.workspace.selectedModelTitle}
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-foreground truncate">
                        {selectedModelObj?.name || currentModel}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {AI_PROVIDERS[currentProvider]?.name || currentProvider}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setActiveTab("models")}
                      className="min-h-11 sm:min-h-9 text-xs cursor-pointer"
                    >
                      {t.workspace.switchModelBtn}
                    </Button>
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-card border border-border space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="drawer-temperature" className="text-sm font-semibold text-foreground">
                      {t.workspace.creativity}
                    </Label>
                    <span className="text-sm font-semibold text-foreground px-2.5 py-0.5 bg-secondary rounded-md tabular-nums">
                      {temp}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground text-pretty">
                    {t.workspace.creativityDesc}
                  </p>
                  <input
                    id="drawer-temperature"
                    type="range"
                    min="0.2"
                    max="1.0"
                    step="0.1"
                    value={temp}
                    onChange={(e) => setTemp(parseFloat(e.target.value))}
                    className="w-full accent-[var(--primary)] cursor-pointer min-h-11"
                  />
                  <div className="flex flex-col gap-1 sm:flex-row sm:justify-between text-xs text-muted-foreground">
                    <span>{t.workspace.tempStructured}</span>
                    <span>{t.workspace.tempRecommended}</span>
                    <span>{t.workspace.tempCreative}</span>
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-card border border-border space-y-2">
                  <Label htmlFor="drawer-directives" className="text-sm font-semibold text-foreground">
                    {t.workspace.customDirectives}
                  </Label>
                  <p className="text-xs text-muted-foreground text-pretty">
                    {t.workspace.directivesDesc}
                  </p>
                  <Textarea
                    id="drawer-directives"
                    value={directives}
                    onChange={(e) => setDirectives(e.target.value)}
                    placeholder={t.workspace.customDirectivesPlaceholder}
                    className="min-h-[120px] text-base sm:text-sm leading-relaxed"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="p-4 bg-card border-t border-border shrink-0 space-y-2.5 pb-safe">
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={handleResetToStandard}
                className="min-h-11 w-full sm:w-auto justify-center text-xs cursor-pointer"
              >
                {t.workspace.standardModePrompt}
              </Button>

              <Button
                type="button"
                onClick={handleApplyClick}
                disabled={!selectedModelObj}
                className="min-h-11 w-full sm:w-auto justify-center px-6 text-sm font-medium cursor-pointer"
              >
                {t.workspace.applyAndClose}
              </Button>
            </div>

            <p className="text-xs text-muted-foreground text-center leading-relaxed text-pretty">
              {t.workspace.byokUnlimitedDrawerHint}
            </p>
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={showBYOKWarning} onOpenChange={setShowBYOKWarning}>
        <DialogContent className="bg-card border border-border text-card-foreground w-[calc(100vw-2rem)] sm:w-full sm:max-w-md max-h-[85dvh] overflow-y-auto p-6 rounded-xl">
          <DialogHeader className="space-y-3">
            <div className="mx-auto w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-700/25 flex items-center justify-center">
              <KeyRound className="w-6 h-6 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            </div>

            <div className="text-center space-y-1.5">
              <DialogTitle className="font-serif text-xl font-semibold text-foreground">
                {t.workspace.apiKeyRequiredTitle}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground leading-relaxed text-pretty">
                {selectedModelObj?.name || currentModel} (
                {AI_PROVIDERS[currentProvider]?.name || currentProvider}) —{" "}
                {t.workspace.byokErrorWarning}
              </DialogDescription>
            </div>
          </DialogHeader>

          <p className="text-xs text-muted-foreground leading-relaxed bg-secondary/50 border border-border rounded-lg p-3 text-pretty">
            {t.workspace.apiKeyRequiredNotice}
          </p>

          <DialogFooter className="flex flex-col sm:flex-col gap-2 bg-transparent border-0 p-0 m-0 pt-2">
            <Button
              type="button"
              onClick={handleGoToSettings}
              className="w-full min-h-11 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{t.workspace.goToSettingsBtn}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={handleSelectFreeAndApply}
              className="w-full min-h-11 text-xs cursor-pointer"
            >
              {t.workspace.useFreeModelBtn}
            </Button>

            <button
              type="button"
              onClick={() => setShowBYOKWarning(false)}
              className="text-xs text-muted-foreground hover:text-foreground text-center min-h-11 transition-colors cursor-pointer"
            >
              {t.workspace.continueWithoutKeyBtn}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
