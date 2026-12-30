type CacheEntry<T> = { data: T; expiresAt: number };

/**
 * In-memory TTL cache with optional max entry count (LRU eviction).
 * Map insertion order is used as LRU order: re-insert on get/set.
 */
export class MemoryCache<T> {
  private store = new Map<string, CacheEntry<T>>();
  private cleanupTimer?: NodeJS.Timeout;

  constructor(
    private defaultTtlMs: number = 900_000,
    cleanupIntervalMs: number = 60_000,
    /** Soft cap on entries; oldest (least-recently used) are dropped first. */
    private maxEntries: number = 128,
    private staleMs: number = 0,
  ) {
    this.cleanupTimer = setInterval(() => {
      const now = Date.now();
      for (const [key, entry] of this.store.entries()) {
        if (now >= entry.expiresAt + this.staleMs) {
          this.store.delete(key);
        }
      }
    }, cleanupIntervalMs);

    if (this.cleanupTimer && typeof this.cleanupTimer.unref === 'function') {
      this.cleanupTimer.unref();
    }
  }

  get(key: string, allowStale = false): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    const now = Date.now();
    if (now >= entry.expiresAt + this.staleMs) {
      this.store.delete(key);
      return undefined;
    }
    if (!allowStale && now >= entry.expiresAt) return undefined;
    // Promote to most-recently used
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.data;
  }

  set(key: string, data: T, ttlMs?: number): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    }
    this.store.set(key, {
      data,
      expiresAt: Date.now() + (ttlMs ?? this.defaultTtlMs),
    });
    this.evictIfNeeded();
  }

  private evictIfNeeded(): void {
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
  }

  get size(): number {
    return this.store.size;
  }

  deletePrefix(prefix: string): void {
    for (const key of this.store.keys()) if (key.startsWith(prefix)) this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  destroy(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = undefined;
    }
    this.store.clear();
  }
}
