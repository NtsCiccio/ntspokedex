export function isTauriApp(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function isBrowserPwa(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  if (!import.meta.env.PROD) return false;
  if (isTauriApp()) return false;
  return document.querySelector('link[rel="manifest"]') !== null;
}
