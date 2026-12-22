import type { ThemePreference } from '../types/zhixu';

const STORAGE_KEY = 'color-scheme';

export function getSavedTheme(): ThemePreference {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark') return raw;
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyThemePreference(pref: ThemePreference): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  const metaContent = pref === 'system' ? 'light dark' : pref;
  if (meta) {
    meta.content = metaContent;
  }
  try {
    if (pref === 'system') {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, pref);
    }
  } catch {
    // Ignore persistence errors
  }
}

export function toggleQuickTheme(currentPref: ThemePreference): ThemePreference {
  const systemDark = getSystemPrefersDark();
  const renderedDark = currentPref === 'system' ? systemDark : currentPref === 'dark';
  const targetDark = !renderedDark;
  // If target matches system preference, revert to system so future OS changes still apply
  const nextPref: ThemePreference = targetDark === systemDark ? 'system' : targetDark ? 'dark' : 'light';
  applyThemePreference(nextPref);
  return nextPref;
}

export function subscribeThemeSync(onChange: (pref: ThemePreference) => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) {
      const next = getSavedTheme();
      applyThemePreference(next);
      onChange(next);
    }
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
