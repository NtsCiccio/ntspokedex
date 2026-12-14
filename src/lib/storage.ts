// localStorage can be disabled or full, and its values are user-editable:
// persistence must never break the app, so both directions fall back quietly.
export function readStored<T>(key: string, parse: (raw: string) => T, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : parse(raw);
  } catch {
    return fallback;
  }
}

export function writeStored(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or disabled: keep the in-memory state instead of crashing
  }
}
