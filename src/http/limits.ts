/** What one visitor and one key may ask of the hosted endpoint. One process serves everybody, so whatever a single caller
 *  could repeat without end took the service away from all the others. */

/** Commands in one request. AI apps send one; a list of thousands kept the process busy until it ran out of memory. */
export const MAX_COMMANDS = 10;

/** Counts per name in windows of `ms`. The list has an upper size: the oldest name goes first. */
export class Window {
  private readonly map = new Map<string, { until: number; n: number }>();
  constructor(readonly max: number, private readonly ms: number, private readonly cap = 20_000) {}

  /** Count one, or `n`. True while it is within the limit. */
  hit(name: string, now = Date.now(), n = 1): boolean {
    let e = this.map.get(name);
    if (!e || e.until <= now) {
      this.map.delete(name);
      if (this.map.size >= this.cap) this.map.delete(this.map.keys().next().value as string);
      e = { until: now + this.ms, n: 0 };
      this.map.set(name, e);
    }
    e.n += n;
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

/** Wrong keys, counted by address. Many AI apps reach us from the few addresses of their maker, so an address is not a
 *  person. A key that is sent again and again counts once a minute, the limit is far above what a stuck app makes, and
 *  beyond it a few new keys are still asked about every second, so somebody who tries again gets in. */
export class WrongKeys {
  private readonly seen = new Window(1, 60_000);
  private readonly from: Window;
  private readonly trickle: Window;
  constructor(max = 600, perSecond = 5) {
    this.from = new Window(max, 60_000);
    this.trickle = new Window(perSecond, 1_000);
  }

  count(ip: string, hash: string, now = Date.now()): void {
    if (this.seen.full(hash, now)) return;
    this.seen.hit(hash, now);
    this.from.hit(ip, now);
  }

  /** Whether a key we do not know yet may be asked about. */
  mayAsk(ip: string, now = Date.now()): boolean {
    return !this.from.full(ip, now) || this.trickle.hit(ip, now);
  }
}

/** Keys the API accepted within the last day (hashes only). They go on working while somebody behind the same address
 *  tries wrong ones. */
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
