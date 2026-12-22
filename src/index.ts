/**
 * ==========================================
 * @module Loriel Next.js Micro-WAF
 * @author Bora Dogan (github.com/LorieL06)
 * @description Zero-dependency, in-memory fixed-window rate limiter for Next.js
 *              Server Actions, Route Handlers and middleware (no Redis needed)
 * ==========================================
 */

interface RateLimitRecord {
    count: number;
    lastReset: number;
}

export interface WafOptions {
    /** Allowed requests per window (default: 5) */
    limit?: number;
    /** Window length in milliseconds (default: 60 000) */
    windowMs?: number;
    /** Upper bound on tracked identifiers to keep memory bounded (default: 10 000) */
    maxEntries?: number;
}

export interface RateLimitResult {
    allowed: boolean;
    /** Requests left in the current window */
    remaining: number;
    /** Milliseconds until the window resets (useful for a Retry-After header) */
    retryAfterMs: number;
}

const DEFAULT_LIMIT = 5;
const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX_ENTRIES = 10_000;
const MAX_IDENTIFIER_LENGTH = 256;

// In-memory store: fine for a single instance or a single serverless region.
// Map keeps insertion order, so the first key is always the oldest one.
const store = new Map<string, RateLimitRecord>();

function positiveInt(value: number | undefined, fallback: number): number {
    return Number.isInteger(value) && (value as number) > 0 ? (value as number) : fallback;
}

/** Removes records whose window has expired; evicts the oldest if still over the cap. */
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

/**
 * Checks and counts one request for the given identifier (IP, session ID, user ID...).
 * Empty or oversized identifiers are rejected so a client cannot bypass or bloat the store.
 */
export function checkRateLimit(identifier: string, options: WafOptions = {}): RateLimitResult {
    const limit = positiveInt(options.limit, DEFAULT_LIMIT);
    const windowMs = positiveInt(options.windowMs, DEFAULT_WINDOW_MS);
    const maxEntries = positiveInt(options.maxEntries, DEFAULT_MAX_ENTRIES);
    const now = Date.now();

    if (typeof identifier !== 'string' || identifier.length === 0 || identifier.length > MAX_IDENTIFIER_LENGTH) {
        return { allowed: false, remaining: 0, retryAfterMs: windowMs };
    }

    let record = store.get(identifier);

    // Window expired: start a new one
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
        // JSON.stringify keeps attacker-controlled values from injecting new log lines
        console.warn(`[LorieL WAF] Rate limit exceeded for identifier: ${JSON.stringify(identifier)}`);
        return { allowed: false, remaining: 0, retryAfterMs };
    }

    record.count++;
    return { allowed: true, remaining: limit - record.count, retryAfterMs };
}

/** Boolean shortcut kept for backward compatibility: true = allow, false = block. */
export function enforceRateLimit(identifier: string, options: WafOptions = {}): boolean {
    return checkRateLimit(identifier, options).allowed;
}

/** Clears the in-memory store (useful in tests). */
export function clearWafMemory(): void {
    store.clear();
}

/** Number of identifiers currently tracked (useful for monitoring and tests). */
export function getTrackedCount(): number {
    return store.size;
}
