/** What one visitor and one key may ask of the hosted endpoint. One process serves everybody, so whatever a single caller
 *  could repeat without end took the service away from all the others. */

/** Commands in one request. AI apps send one; a list of thousands kept the process busy until it ran out of memory. */
export const MAX_COMMANDS = 10;

/** Counts per name in windows of `ms`. The list has an upper size: the oldest name goes first. */
export class Window {
  private readonly map = new Map<string, { until: number; n: number }>();
  constructor(readonly max: number, private readonly ms: number, private readonly cap = 20_000) {}

  /** Count one. True while it is within the limit. */
  hit(name: string, now = Date.now()): boolean {
    let e = this.map.get(name);
    if (!e || e.until <= now) {
      this.map.delete(name);
      if (this.map.size >= this.cap) this.map.delete(this.map.keys().next().value as string);
      e = { until: now + this.ms, n: 0 };
      this.map.set(name, e);
    }
    e.n += 1;
    return e.n <= this.max;
  }

  /** Whether the limit is used up, without counting. */
  full(name: string, now = Date.now()): boolean {
    const e = this.map.get(name);
    return !!e && e.until > now && e.n >= this.max;
  }
}

/** Requests of one key that run at the same time. */
export class Slots {
  private readonly map = new Map<string, number>();
  constructor(private readonly max: number) {}

  take(name: string): boolean {
    const n = this.map.get(name) ?? 0;
    if (n >= this.max) return false;
    this.map.set(name, n + 1);
    return true;
  }

  give(name: string): void {
    const n = (this.map.get(name) ?? 1) - 1;
    if (n > 0) this.map.set(name, n);
    else this.map.delete(name);
  }
}

/** Keys the API accepted within the last day (hashes only). They go on working while somebody behind the same address
 *  tries wrong ones: many AI apps reach us from the few addresses of their maker. */
export class KnownKeys {
  private readonly map = new Map<string, number>();
  constructor(private readonly ms = 86_400_000, private readonly cap = 20_000) {}

  add(hash: string, now = Date.now()): void {
    this.map.delete(hash);
    if (this.map.size >= this.cap) this.map.delete(this.map.keys().next().value as string);
    this.map.set(hash, now + this.ms);
  }

  has(hash: string, now = Date.now()): boolean {
    return (this.map.get(hash) ?? 0) > now;
  }

  drop(hash: string): void {
    this.map.delete(hash);
  }
}
