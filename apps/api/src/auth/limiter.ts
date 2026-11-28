// In-memory attempt counter. Resets on restart; enough for a single demo server.
export class Limiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  constructor(
    private max: number,
    private windowMs: number,
  ) {}

  // Counts the attempt and returns false once the limit is passed.
  take(key: string, now = Date.now()): boolean {
    if (this.hits.size > 10_000) {
      for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
    }
    const h = this.hits.get(key);
    if (!h || h.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    return ++h.count <= this.max;
  }

  clear(key: string) {
    this.hits.delete(key);
  }
}
