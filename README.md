<div align="center">
  <h1> 𝓖𝓪𝔃𝓲 𝓜. 𝓚𝓮𝓶𝓪𝓵 </h1>
</div>

# loriel-micro-waf

[![CI](https://github.com/LorieL06/loriel-micro-waf/actions/workflows/ci.yml/badge.svg)](https://github.com/LorieL06/loriel-micro-waf/actions/workflows/ci.yml)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)

A zero-dependency, in-memory rate limiter (micro-WAF) for Next.js Server Actions, Route Handlers and middleware.
It slows down brute-force logins and form spam without needing Redis.

## Features
- Fixed-window rate limiting per identifier (IP, session ID, user ID)
- `checkRateLimit` returns `remaining` and `retryAfterMs`, so you can send a `Retry-After` header
- Bounded memory: expired records are pruned and the store never grows past `maxEntries`
- Rejects empty or oversized identifiers so a client cannot bypass or bloat the store
- Log lines are escaped, so a crafted identifier cannot inject fake log entries
- No runtime dependencies, strict TypeScript, tested with `node:test`

## Install and build
```bash
git clone https://github.com/LorieL06/loriel-micro-waf.git
cd loriel-micro-waf
npm ci
npm run build   # outputs dist/
npm test        # builds and runs the tests
```

## Usage

### Server Action
```typescript
'use server';
import { headers } from 'next/headers';
import { enforceRateLimit } from 'loriel-next-waf';

export async function submitForm() {
    const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';

    // Block if more than 5 requests in 60 seconds
    if (!enforceRateLimit(ip, { limit: 5, windowMs: 60_000 })) {
        throw new Error('Too many requests. Please wait.');
    }
    return 'Success! Form submitted.';
}
```

### Route Handler with `Retry-After`
```typescript
import { checkRateLimit } from 'loriel-next-waf';

export async function POST(req: Request) {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
    const { allowed, retryAfterMs } = checkRateLimit(ip, { limit: 10, windowMs: 60_000 });
    if (!allowed) {
        return new Response('Too many requests', {
            status: 429,
            headers: { 'Retry-After': String(Math.ceil(retryAfterMs / 1000)) },
        });
    }
    return Response.json({ ok: true });
}
```

## Options
| Option | Default | Meaning |
|---|---|---|
| `limit` | `5` | Allowed requests per window |
| `windowMs` | `60000` | Window length in milliseconds |
| `maxEntries` | `10000` | Maximum identifiers kept in memory |

Invalid values (zero, negative, non-integer) fall back to the defaults.

## Limitations
- The store lives in process memory. With several instances or regions, each one counts separately; use Redis or your platform's rate limiting for shared limits.
- Only trust `x-forwarded-for` when your host (for example Vercel or a reverse proxy you control) sets it; otherwise a client can spoof it.

## TR

Next.js Server Action, Route Handler ve middleware için hiçbir bağımlılığı olmayan, RAM üzerinde çalışan bir istek sınırlayıcı (mini WAF). Redis gerektirmeden brute-force giriş denemelerini ve form spamini yavaşlatır.

- Kimlik başına (IP, oturum, kullanıcı) sabit pencereli sınırlama
- `checkRateLimit` kalan hakkı ve `Retry-After` için bekleme süresini döndürür
- Bellek sınırlı: süresi dolan kayıtlar temizlenir, kayıt sayısı `maxEntries`'i geçmez
- Boş veya çok uzun kimlikler reddedilir, log satırları kaçışlanır (log injection engellenir)
- Kurulum: `npm ci`, derleme: `npm run build`, test: `npm test`

Not: Sayaç her sunucu örneğinin kendi belleğinde tutulur. Birden fazla örnek varsa ortak sınır için Redis gibi paylaşılan bir depo gerekir.

## License
MIT © Bora Doğan
