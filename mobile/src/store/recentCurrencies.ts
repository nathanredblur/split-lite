import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { CURRENCIES } from '~/lib/currency';

import { storage } from '@/lib/storage';

const MAX_RECENT_CURRENCIES = 5;

const isKnownCurrency = (code: unknown): code is string =>
  'string' === typeof code && CURRENCIES.some((currency) => currency.code === code);

/** `code` first, then the others, without duplicates or unknown codes. */
export const addRecentCurrency = (recent: string[], code: string) =>
  isKnownCurrency(code)
    ? [code, ...recent.filter((other) => other !== code)].slice(0, MAX_RECENT_CURRENCIES)
    : recent;

interface RecentCurrenciesState {
  /** Currencies used on this device, newest first. */
  recent: string[];
  remember: (code: string) => void;
  /** Forgets them, e.g. on sign-out. */
  clear: () => void;
}

/** Known codes only, without duplicates, newest first. */
const parseRecentCurrencies = (value: unknown) =>
  Array.isArray(value)
    ? value
        .filter((code): code is string => 'string' === typeof code)
        .reduceRight<string[]>((recent, code) => addRecentCurrency(recent, code), [])
    : [];

/** Currencies recently used on this device, newest first. */
export const useRecentCurrencies = create<RecentCurrenciesState>()(
  persist(
    (set) => ({
      recent: [],
      remember: (code) => set((state) => ({ recent: addRecentCurrency(state.recent, code) })),
      clear: () => set({ recent: [] }),
    }),
    {
      name: 'splitlite.recentCurrencies',
      storage: createJSONStorage(() => storage),
      partialize: (state) => ({ recent: state.recent }),
      merge: (persisted, current) => ({
        ...current,
        recent: parseRecentCurrencies((persisted as { recent?: unknown } | undefined)?.recent),
      }),
    },
  ),
);
