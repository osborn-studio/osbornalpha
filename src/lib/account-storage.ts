// null denotes the local guest workspace. Bare keys remain archived.
export function accountKey(base: string, ownerId: string | null) {
  return `${base}:${ownerId ?? 'guest'}`;
}

// Keep edits usable for the lifetime of the document if storage is disabled
// or full. A failed removal needs a tombstone until the next successful write.
const fallback = new Map<string, string | null>();
export const accountStorage = {
  getItem(key: string) {
    if (fallback.has(key)) return fallback.get(key) ?? null;
    try { return window.localStorage.getItem(key); } catch { return null; }
  },
  setItem(key: string, value: string) {
    try {
      window.localStorage.setItem(key, value);
      fallback.delete(key);
    } catch { fallback.set(key, value); }
  },
  removeItem(key: string) {
    try {
      window.localStorage.removeItem(key);
      fallback.delete(key);
    } catch { fallback.set(key, null); }
  },
  isVolatile(key: string) { return fallback.get(key) != null; },
};
