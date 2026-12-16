"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { DEFAULT_DAILY_LIMIT } from "@/utils/limits";

interface QuotaContextType {
  dailyLimit: number;
  setDailyLimit: (limit: number | ((prev: number) => number)) => void;
  decrementLimit: () => void;
  resetToInitial: () => void;
}

const QuotaContext = createContext<QuotaContextType | undefined>(undefined);
const ONE_MINUTE_MS = 60_000;

function getUtcDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function QuotaProvider({
  initialLimit = DEFAULT_DAILY_LIMIT,
  children,
}: {
  initialLimit?: number;
  children: React.ReactNode;
}) {
  const [dailyLimit, setDailyLimit] = useState(initialLimit);
  const [prevInitialLimit, setPrevInitialLimit] = useState(initialLimit);

  // Sync server-provided quota changes without a cascading useEffect.
  if (prevInitialLimit !== initialLimit) {
    setPrevInitialLimit(initialLimit);
    setDailyLimit(initialLimit);
  }

  // Detect UTC midnight rollover while the page is open. Always reset to
  // DEFAULT_DAILY_LIMIT (5), never a stale initialLimit from before midnight.
  useEffect(() => {
    let lastDay = getUtcDayKey();
    const interval = setInterval(() => {
      const currentDay = getUtcDayKey();
      if (currentDay !== lastDay) {
        lastDay = currentDay;
        setDailyLimit(DEFAULT_DAILY_LIMIT);
      }
    }, ONE_MINUTE_MS);
    return () => clearInterval(interval);
  }, []);

  const decrementLimit = () => {
    setDailyLimit((prev) => Math.max(0, prev - 1));
  };

  const resetToInitial = () => {
    setDailyLimit(initialLimit);
  };

  return (
    <QuotaContext.Provider value={{ dailyLimit, setDailyLimit, decrementLimit, resetToInitial }}>
      {children}
    </QuotaContext.Provider>
  );
}

export function useQuota() {
  const context = useContext(QuotaContext);
  if (!context) {
    throw new Error("useQuota must be used within a QuotaProvider");
  }
  return context;
}

export function useOptionalQuota() {
  return useContext(QuotaContext);
}
