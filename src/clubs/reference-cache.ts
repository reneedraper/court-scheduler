// Caches club data that almost never changes (courts, reservation types,
// facility hours, activities), so a time-list view only calls the clubs
// for the day's availability. Live availability is never cached here.
//
// It lives in this instance's memory: on serverless an entry lasts as long
// as the instance does, which is often minutes and never guaranteed. That
// is enough for data this stable, and stale data costs little (the club
// rejects at booking, and booking handles that).

/** How long reference data is reused before asking the club again. */
export const REFERENCE_TTL_MS = 60 * 60 * 1000;

export interface ReferenceCache {
  /**
   * The cached value for `key`, or `load()`'s result, kept for the TTL.
   * Calls that arrive while a load is running share it. A failed load is
   * not kept, so the next call asks the club again.
   */
  get<T>(key: string, load: () => Promise<T>): Promise<T>;
}

export function createReferenceCache(options: {
  ttlMs: number;
  /** Milliseconds; injectable for tests. */
  now?: () => number;
}): ReferenceCache {
  const { ttlMs, now = Date.now } = options;
  const entries = new Map<
    string,
    { expiresAt: number; value: Promise<unknown> }
  >();

  return {
    get<T>(key: string, load: () => Promise<T>): Promise<T> {
      const entry = entries.get(key);
      if (entry && entry.expiresAt > now()) return entry.value as Promise<T>;

      const value = load();
      entries.set(key, { expiresAt: now() + ttlMs, value });
      value.catch(() => {
        // Only remove our own entry: a newer load may have replaced it.
        if (entries.get(key)?.value === value) entries.delete(key);
      });
      return value;
    },
  };
}

type NoArgMethods<T> = {
  [K in keyof T]: T[K] extends () => Promise<unknown> ? K : never;
}[keyof T];

/**
 * A copy of `client` whose listed no-argument methods go through the
 * cache. `scope` keeps clubs apart: use the club id and base URL, never
 * the API key.
 */
export function withReferenceCache<T extends object>(
  client: T,
  cache: ReferenceCache,
  scope: string,
  methods: readonly NoArgMethods<T>[],
): T {
  const cached = { ...client };
  for (const method of methods) {
    const original = client[method] as () => Promise<unknown>;
    (cached as Record<PropertyKey, unknown>)[method] = () =>
      cache.get(`${scope}|${String(method)}`, () => original.call(client));
  }
  return cached;
}

/** Shared by every request this instance serves. */
export const referenceCache = createReferenceCache({
  ttlMs: REFERENCE_TTL_MS,
});
