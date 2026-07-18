const CACHE_VERSION = 1;

type CacheEnvelope<T> = {
  version: number;
  cachedAt: number;
  payload: T;
};

export const readPageCache = <T,>(key: string, maxAgeMs = 10 * 60 * 1000): T | null => {
  if (typeof window === 'undefined') return null;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || 'null') as CacheEnvelope<T> | null;
    if (!parsed || parsed.version !== CACHE_VERSION || !parsed.payload) return null;
    if (Date.now() - Number(parsed.cachedAt || 0) > maxAgeMs) return null;
    return parsed.payload;
  } catch {
    return null;
  }
};

export const writePageCache = <T,>(key: string, payload: T) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify({
      version: CACHE_VERSION,
      cachedAt: Date.now(),
      payload,
    }));
  } catch {
    // localStorage can be full or unavailable; page data can still load normally.
  }
};
