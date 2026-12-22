import { registerSW } from 'virtual:pwa-register';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function initPwa(onUpdateAvailable: (applyUpdate: () => void) => void): void {
  if (typeof window === 'undefined' || isTauriRuntime()) return;

  // Request persistent storage so mobile browsers are less likely to evict local JSON banks
  if ('storage' in navigator && typeof navigator.storage?.persist === 'function') {
    navigator.storage.persist().catch(() => {});
  }

  if (!('serviceWorker' in navigator)) return;

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      onUpdateAvailable(() => {
        void updateSW(true);
      });
    },
  });
}
