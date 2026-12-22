import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const waf = require('../dist/index.js');

beforeEach(() => {
    waf.clearWafMemory();
    mock.timers.reset();
    mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
    mock.method(console, 'warn', () => {});
});

test('allows requests up to the limit, then blocks', () => {
    for (let i = 0; i < 3; i++) assert.equal(waf.enforceRateLimit('1.2.3.4', { limit: 3 }), true);
    assert.equal(waf.enforceRateLimit('1.2.3.4', { limit: 3 }), false);
});

test('identifiers are counted separately', () => {
    assert.equal(waf.enforceRateLimit('a', { limit: 1 }), true);
    assert.equal(waf.enforceRateLimit('b', { limit: 1 }), true);
    assert.equal(waf.enforceRateLimit('a', { limit: 1 }), false);
});

test('window resets after windowMs', () => {
    assert.equal(waf.enforceRateLimit('ip', { limit: 1, windowMs: 1000 }), true);
    assert.equal(waf.enforceRateLimit('ip', { limit: 1, windowMs: 1000 }), false);
    mock.timers.tick(1000);
    assert.equal(waf.enforceRateLimit('ip', { limit: 1, windowMs: 1000 }), true);
});

test('checkRateLimit reports remaining and retryAfterMs', () => {
    const first = waf.checkRateLimit('ip', { limit: 2, windowMs: 5000 });
    assert.deepEqual(first, { allowed: true, remaining: 1, retryAfterMs: 5000 });
    mock.timers.tick(2000);
    waf.checkRateLimit('ip', { limit: 2, windowMs: 5000 });
    const blocked = waf.checkRateLimit('ip', { limit: 2, windowMs: 5000 });
    assert.deepEqual(blocked, { allowed: false, remaining: 0, retryAfterMs: 3000 });
});

test('rejects empty and oversized identifiers', () => {
    assert.equal(waf.enforceRateLimit(''), false);
    assert.equal(waf.enforceRateLimit('x'.repeat(257)), false);
    assert.equal(waf.getTrackedCount(), 0);
});

test('invalid options fall back to defaults', () => {
    for (let i = 0; i < 5; i++) assert.equal(waf.enforceRateLimit('ip', { limit: -1, windowMs: Number.NaN }), true);
    assert.equal(waf.enforceRateLimit('ip', { limit: 0 }), false);
});

test('memory stays bounded by maxEntries', () => {
    for (let i = 0; i < 50; i++) waf.enforceRateLimit(`ip-${i}`, { maxEntries: 10 });
    assert.ok(waf.getTrackedCount() <= 10);
});

test('expired records are pruned before evicting live ones', () => {
    for (let i = 0; i < 5; i++) waf.enforceRateLimit(`old-${i}`, { windowMs: 1000, maxEntries: 5 });
    mock.timers.tick(1000);
    waf.enforceRateLimit('new', { windowMs: 1000, maxEntries: 5 });
    assert.equal(waf.getTrackedCount(), 1);
});

test('log line cannot be split by a crafted identifier', () => {
    waf.enforceRateLimit('evil\nFAKE LOG', { limit: 0 });
    waf.enforceRateLimit('evil\nFAKE LOG', { limit: 1 });
    waf.enforceRateLimit('evil\nFAKE LOG', { limit: 1 });
    const msg = console.warn.mock.calls.at(-1).arguments[0];
    assert.ok(!msg.includes('\n'));
});
