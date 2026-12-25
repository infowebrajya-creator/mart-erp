import { useState, useEffect, useCallback } from 'react';

export type BillingUiTheme = 'classic' | 'compact';

const STORAGE_KEY = 'webrajya_billing_ui_theme';
const THEME_CHANGE_EVENT = 'webrajya-billing-theme-change';

function readStoredTheme(): BillingUiTheme {
  if (typeof window === 'undefined') return 'classic';
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    return val === 'compact' ? 'compact' : 'classic';
  } catch {
    return 'classic';
  }
}

export function setStoredBillingTheme(theme: BillingUiTheme): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: theme }));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * Per-device UI theme preference ('classic' | 'compact') stored in localStorage.
 * Switching updates all mounted subscribers immediately without touching open carts or DB.
 */
export function useBillingTheme(): [BillingUiTheme, (theme: BillingUiTheme) => void] {
  const [theme, setThemeState] = useState<BillingUiTheme>(() => readStoredTheme());

  useEffect(() => {
    const onCustomChange = (e: Event) => {
      const next = (e as CustomEvent<BillingUiTheme>).detail;
      if (next === 'classic' || next === 'compact') {
        setThemeState(next);
      } else {
        setThemeState(readStoredTheme());
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setThemeState(readStoredTheme());
      }
    };

    window.addEventListener(THEME_CHANGE_EVENT, onCustomChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, onCustomChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setTheme = useCallback((next: BillingUiTheme) => {
    setThemeState(next);
    setStoredBillingTheme(next);
  }, []);

  return [theme, setTheme];
}
