interface RateLimitRecord {
    count: number;
    lastReset: number;
}

export interface WafOptions {
    limit?: number;
    windowMs?: number;
    maxEntries?: number;
}

export interface RateLimitResult {
    allowed: boolean;
    remaining: number;
    retryAfterMs: number;
}

const DEFAULT_LIMIT = 5;
const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX_ENTRIES = 10_000;
const MAX_IDENTIFIER_LENGTH = 256;

const store = new Map<string, RateLimitRecord>();

function positiveInt(value: number | undefined, fallback: number): number {
    return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback;
}

function prune(now: number, windowMs: number, maxEntries: number): void {
    for (const [key, record] of store) {
        if (now - record.lastReset >= windowMs) store.delete(key);
    }
    while (store.size >= maxEntries) {
        const oldest = store.keys().next().value;
        if (oldest === undefined) break;
        store.delete(oldest);
    }
}

export function checkRateLimit(identifier: string, options: WafOptions = {}): RateLimitResult {
    const limit = positiveInt(options.limit, DEFAULT_LIMIT);
    const windowMs = positiveInt(options.windowMs, DEFAULT_WINDOW_MS);
    const maxEntries = positiveInt(options.maxEntries, DEFAULT_MAX_ENTRIES);
    const now = Date.now();

    if (typeof identifier !== 'string' || identifier.length === 0 || identifier.length > MAX_IDENTIFIER_LENGTH) {
        return { allowed: false, remaining: 0, retryAfterMs: windowMs };
    }

    let record = store.get(identifier);

    if (record && now - record.lastReset >= windowMs) {
        store.delete(identifier);
        record = undefined;
    }

    if (!record) {
        if (store.size >= maxEntries) prune(now, windowMs, maxEntries);
        record = { count: 0, lastReset: now };
        store.set(identifier, record);
    }

    const retryAfterMs = Math.max(0, record.lastReset + windowMs - now);

    if (record.count >= limit) {
        console.warn(`[LorieL WAF] Rate limit exceeded for identifier: ${JSON.stringify(identifier)}`);
        return { allowed: false, remaining: 0, retryAfterMs };
    }

    record.count++;
    return { allowed: true, remaining: limit - record.count, retryAfterMs };
}

export function enforceRateLimit(identifier: string, options: WafOptions = {}): boolean {
    return checkRateLimit(identifier, options).allowed;
}

export function clearWafMemory(): void {
    store.clear();
}

export function getTrackedCount(): number {
    return store.size;
}
