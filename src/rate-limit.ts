/**
 * Small bounded in-memory limiter for a single-process deployment.
 *
 * Each attempt is reserved before expensive password/TOTP verification, so a
 * concurrent burst cannot pass the check simultaneously and then all record
 * failures afterwards. Entries are capped; active blocks are never evicted to
 * make room for new keys (new keys fail closed until capacity is available).
 */

export interface AttemptRule {
  maxFailures: number;
  windowMs: number;
  blockMs: number;
}

export interface AttemptLease {
  allowed: boolean;
  retryAfterSeconds: number;
  finish(success: boolean): void;
  cancel(): void;
}

interface Bucket {
  count: number;
  windowStart: number;
  blockedUntil: number;
  inFlight: number;
  lastTouch: number;
}

export class AttemptLimiter {
  private readonly clock: () => Date;
  private readonly maxEntries: number;
  private readonly clearOnSuccess: boolean;
  private readonly buckets = new Map<string, Bucket>();

  constructor(options: { clock?: () => Date; maxEntries?: number; clearOnSuccess?: boolean } = {}) {
    this.clock = options.clock ?? (() => new Date());
    this.maxEntries = Math.max(16, options.maxEntries ?? 50_000);
    this.clearOnSuccess = options.clearOnSuccess !== false;
  }

  get size(): number {
    return this.buckets.size;
  }

  private now(): number {
    return this.clock().getTime();
  }

  private expired(bucket: Bucket, now: number, rule: AttemptRule): boolean {
    return (
      bucket.blockedUntil <= now &&
      now - bucket.windowStart >= rule.windowMs &&
      bucket.inFlight === 0
    );
  }

  private makeRoom(now: number, rule: AttemptRule): boolean {
    for (const [key, bucket] of this.buckets) {
      if (this.expired(bucket, now, rule)) {
        this.buckets.delete(key);
      }
    }
    if (this.buckets.size < this.maxEntries) {
      return true;
    }
    // Evict the oldest entry that is neither blocked nor currently verifying.
    let evictKey: string | null = null;
    let oldest = Number.POSITIVE_INFINITY;
    for (const [key, bucket] of this.buckets) {
      if (bucket.blockedUntil <= now && bucket.inFlight === 0 && bucket.lastTouch < oldest) {
        evictKey = key;
        oldest = bucket.lastTouch;
      }
    }
    if (evictKey) {
      this.buckets.delete(evictKey);
      return true;
    }
    return false;
  }

  private retryFor(bucket: Bucket, now: number, rule: AttemptRule): number {
    const until = bucket.blockedUntil > now ? bucket.blockedUntil : bucket.windowStart + rule.windowMs;
    return Math.max(1, Math.ceil((until - now) / 1000));
  }

  private release(bucket: Bucket | undefined, rule: AttemptRule, success: boolean): void {
    if (!bucket) {
      return;
    }
    const now = this.now();
    bucket.lastTouch = now;
    bucket.inFlight = Math.max(0, bucket.inFlight - 1);
    if (success) {
      if (this.clearOnSuccess) {
        bucket.count = 0;
        bucket.windowStart = now;
        bucket.blockedUntil = 0;
      }
      return;
    }
    if (now >= bucket.windowStart + rule.windowMs && bucket.blockedUntil <= now) {
      bucket.count = 0;
      bucket.windowStart = now;
    }
    bucket.count += 1;
    if (bucket.count >= rule.maxFailures) {
      bucket.blockedUntil = now + rule.blockMs;
    }
  }

  begin(key: string, rule: AttemptRule): AttemptLease {
    if (!Number.isInteger(rule.maxFailures) || rule.maxFailures < 1 || rule.windowMs < 1 || rule.blockMs < 1) {
      throw new Error("invalid rate-limit rule");
    }
    const now = this.now();
    let bucket = this.buckets.get(key);
    if (bucket && this.expired(bucket, now, rule)) {
      this.buckets.delete(key);
      bucket = undefined;
    }
    if (!bucket) {
      if (!this.makeRoom(now, rule)) {
        return {
          allowed: false,
          retryAfterSeconds: 60,
          finish: () => undefined,
          cancel: () => undefined
        };
      }
      bucket = { count: 0, windowStart: now, blockedUntil: 0, inFlight: 0, lastTouch: now };
      this.buckets.set(key, bucket);
    }
    if (bucket.blockedUntil > now) {
      return {
        allowed: false,
        retryAfterSeconds: this.retryFor(bucket, now, rule),
        finish: () => undefined,
        cancel: () => undefined
      };
    }
    if (now >= bucket.windowStart + rule.windowMs) {
      bucket.count = 0;
      bucket.windowStart = now;
      bucket.blockedUntil = 0;
    }
    if (bucket.count + bucket.inFlight >= rule.maxFailures) {
      return {
        allowed: false,
        retryAfterSeconds: this.retryFor(bucket, now, rule),
        finish: () => undefined,
        cancel: () => undefined
      };
    }
    bucket.inFlight += 1;
    bucket.lastTouch = now;
    let settled = false;
    return {
      allowed: true,
      retryAfterSeconds: 0,
      finish: (success: boolean) => {
        if (settled) {
          return;
        }
        settled = true;
        this.release(bucket, rule, success);
      },
      cancel: () => {
        if (settled) {
          return;
        }
        settled = true;
        if (bucket) {
          bucket.inFlight = Math.max(0, bucket.inFlight - 1);
          bucket.lastTouch = this.now();
        }
      }
    };
  }
}
