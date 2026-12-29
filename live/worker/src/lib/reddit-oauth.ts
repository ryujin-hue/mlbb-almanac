/**
 * Klien Reddit OAuth2 rasmi untuk Cloudflare Worker.
 *
 * Rujukan rasmi Reddit Data API:
 *   - Token endpoint : POST https://www.reddit.com/api/v1/access_token
 *   - OAuth API host : https://oauth.reddit.com
 *   - Scopes minima  : `read` (bacaan carian subreddit awam)
 *
 * Flow yang disokong (mengikut secrets Worker):
 *   1. `refresh_token`      — apabila REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET,
 *                             dan REDDIT_REFRESH_TOKEN ditetapkan.
 *   2. `client_credentials` — app-only (bacaan awam tanpa konteks pengguna)
 *                             apabila REDDIT_CLIENT_ID dan REDDIT_CLIENT_SECRET ditetapkan.
 *
 * Prinsip keselamatan:
 *   - Tiada kredensial hardcoded.
 *   - Tiada proxy, User-Agent spoofing, atau IP rotation.
 *   - Token OAuth tidak pernah didedahkan dalam log, mesej ralat, atau respons API.
 */
import type { Env } from '../types';
import { sleep } from './time';

export const REDDIT_TOKEN_URL = 'https://www.reddit.com/api/v1/access_token';
export const REDDIT_OAUTH_BASE = 'https://oauth.reddit.com';
export const REDDIT_DEFAULT_USER_AGENT =
  'web:mlbb-almanac:v2.0 (+https://mlbb-almanac.pages.dev)';

export const REDDIT_TOKEN_KV_KEY = 'reddit:oauth:token';
export const REDDIT_COOLDOWN_KV_KEY = 'reddit:oauth:cooldown';

const TOKEN_EXPIRY_SKEW_MS = 120_000;
const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_RETRIES = 2;
const MIN_COOLDOWN_SECONDS = 60;
const MAX_COOLDOWN_SECONDS = 3_600;

export type RedditOAuthGrant = 'refresh_token' | 'client_credentials';

export type RedditErrorCode =
  | 'missing_credentials'
  | 'http_401'
  | 'http_403'
  | 'http_429'
  | 'http_5xx'
  | 'timeout'
  | 'invalid_response'
  | 'upstream_error';

export interface RedditOAuthConfig {
  configured: boolean;
  grant: RedditOAuthGrant | null;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  userAgent: string;
  missingSecrets: string[];
}

export interface CachedRedditToken {
  access_token: string;
  token_type: string;
  scope: string | null;
  expires_at_ms: number;
  grant: RedditOAuthGrant;
}

export interface RedditRateLimitInfo {
  remaining: number | null;
  used: number | null;
  resetSeconds: number | null;
  retryAfterSeconds: number | null;
}

export type RedditFetchResult<T> =
  | {
      ok: true;
      data: T;
      status: number;
      rateLimit: RedditRateLimitInfo;
      grant: RedditOAuthGrant;
    }
  | {
      ok: false;
      code: RedditErrorCode;
      status: number | null;
      message: string;
      retryAfterSeconds: number | null;
      missingSecrets?: string[];
      rateLimit?: RedditRateLimitInfo;
    };

let memoryToken: CachedRedditToken | null = null;
let memoryCooldownUntilMs = 0;

export function __resetRedditOAuthMemory(): void {
  memoryToken = null;
  memoryCooldownUntilMs = 0;
}

/** Semak konfigurasi OAuth Reddit tanpa mendedahkan nilai secret. */
export function resolveRedditOAuthConfig(env: Env): RedditOAuthConfig {
  const clientId = (env.REDDIT_CLIENT_ID ?? '').trim();
  const clientSecret = (env.REDDIT_CLIENT_SECRET ?? '').trim();
  const refreshToken = (env.REDDIT_REFRESH_TOKEN ?? '').trim();
  const userAgent = (env.REDDIT_USER_AGENT ?? '').trim() || REDDIT_DEFAULT_USER_AGENT;

  const missingSecrets: string[] = [];
  if (!clientId) missingSecrets.push('REDDIT_CLIENT_ID');
  if (!clientSecret) missingSecrets.push('REDDIT_CLIENT_SECRET');

  if (missingSecrets.length > 0) {
    return {
      configured: false,
      grant: null,
      clientId: '',
      clientSecret: '',
      refreshToken: '',
      userAgent,
      missingSecrets,
    };
  }

  return {
    configured: true,
    grant: refreshToken ? 'refresh_token' : 'client_credentials',
    clientId,
    clientSecret,
    refreshToken,
    userAgent,
    missingSecrets: [],
  };
}

/** Kesan teks sekatan rangkaian atau HTML yang bukan JSON sah. */
export function isBlockedPayloadText(text: string): boolean {
  const sample = (text ?? '').slice(0, 2000).toLowerCase();
  if (!sample) return false;
  return (
    sample.includes("you've been blocked by network security") ||
    sample.includes('blocked by network security') ||
    sample.includes('whoa there, pardner') ||
    sample.includes('<!doctype html') ||
    sample.includes('<html')
  );
}

function parseHeaderNumber(headers: Headers, name: string): number | null {
  const raw = headers.get(name);
  if (raw === null || raw.trim() === '') return null;
  const parsed = Number(raw.trim());
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function extractRateLimitHeaders(headers: Headers): RedditRateLimitInfo {
  return {
    remaining: parseHeaderNumber(headers, 'x-ratelimit-remaining'),
    used: parseHeaderNumber(headers, 'x-ratelimit-used'),
    resetSeconds: parseHeaderNumber(headers, 'x-ratelimit-reset'),
    retryAfterSeconds: parseHeaderNumber(headers, 'retry-after'),
  };
}

/** Buang sebarang nilai sensitif jika tidak sengaja masuk ke mesej ralat. */
function sanitizeMessage(raw: string, config: RedditOAuthConfig, token?: string): string {
  let msg = raw;
  for (const secret of [config.clientId, config.clientSecret, config.refreshToken, token ?? '']) {
    if (secret && secret.length >= 4) {
      msg = msg.split(secret).join('[REDACTED]');
    }
  }
  return msg.slice(0, 220);
}

function toBasicAuth(clientId: string, clientSecret: string): string {
  return `Basic ${btoa(`${clientId}:${clientSecret}`)}`;
}

function isTokenUsable(token: CachedRedditToken | null, grant: RedditOAuthGrant, nowMs: number): boolean {
  if (!token || !token.access_token) return false;
  if (token.grant !== grant) return false;
  return token.expires_at_ms - TOKEN_EXPIRY_SKEW_MS > nowMs;
}

async function readCachedToken(kv: KVNamespace | undefined, grant: RedditOAuthGrant, nowMs: number): Promise<CachedRedditToken | null> {
  if (isTokenUsable(memoryToken, grant, nowMs)) return memoryToken;
  if (!kv) return null;

  const stored = await kv.get<CachedRedditToken>(REDDIT_TOKEN_KV_KEY, 'json');
  if (stored && isTokenUsable(stored, grant, nowMs)) {
    memoryToken = stored;
    return stored;
  }
  return null;
}

async function writeCachedToken(kv: KVNamespace | undefined, token: CachedRedditToken, expiresInSeconds: number): Promise<void> {
  memoryToken = token;
  if (!kv) return;
  const ttl = Math.max(60, Math.floor(expiresInSeconds) - 120);
  await kv.put(REDDIT_TOKEN_KV_KEY, JSON.stringify(token), { expirationTtl: ttl });
}

export async function invalidateRedditAccessToken(kv?: KVNamespace): Promise<void> {
  memoryToken = null;
  if (kv) {
    await kv.delete(REDDIT_TOKEN_KV_KEY);
  }
}

export async function readRedditCooldownUntil(kv?: KVNamespace): Promise<number> {
  if (memoryCooldownUntilMs > Date.now()) return memoryCooldownUntilMs;
  if (!kv) return 0;
  const raw = await kv.get<{ until_ms?: number }>(REDDIT_COOLDOWN_KV_KEY, 'json');
  const until = typeof raw?.until_ms === 'number' && Number.isFinite(raw.until_ms) ? raw.until_ms : 0;
  if (until > Date.now()) memoryCooldownUntilMs = until;
  return until;
}

export async function writeRedditCooldown(
  kv: KVNamespace | undefined,
  seconds: number,
  reason: string
): Promise<number> {
  const clamped = Math.max(MIN_COOLDOWN_SECONDS, Math.min(MAX_COOLDOWN_SECONDS, Math.ceil(seconds)));
  const untilMs = Date.now() + clamped * 1000;
  memoryCooldownUntilMs = untilMs;
  if (kv) {
    await kv.put(
      REDDIT_COOLDOWN_KV_KEY,
      JSON.stringify({ until_ms: untilMs, reason, set_at: new Date().toISOString() }),
      { expirationTtl: clamped }
    );
  }
  return clamped;
}

export interface RequestOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  nowMs?: number;
  forceRefreshToken?: boolean;
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Dapatkan access token OAuth2 Reddit daripada cache KV atau tukar token baharu
 * melalui endpoint rasmi `POST https://www.reddit.com/api/v1/access_token`.
 */
export async function getRedditAccessToken(
  env: Env,
  kv?: KVNamespace,
  options: RequestOptions = {}
): Promise<
  | { ok: true; token: CachedRedditToken; fromCache: boolean }
  | {
      ok: false;
      code: RedditErrorCode;
      status: number | null;
      message: string;
      retryAfterSeconds: number | null;
      missingSecrets?: string[];
    }
> {
  const config = resolveRedditOAuthConfig(env);
  if (!config.configured || !config.grant) {
    return {
      ok: false,
      code: 'missing_credentials',
      status: null,
      message: `Kredensial Reddit OAuth belum dikonfigurasi (${config.missingSecrets.join(', ')}).`,
      retryAfterSeconds: null,
      missingSecrets: config.missingSecrets,
    };
  }

  const nowMs = options.nowMs ?? Date.now();
  if (!options.forceRefreshToken) {
    const cached = await readCachedToken(kv, config.grant, nowMs);
    if (cached) {
      return { ok: true, token: cached, fromCache: true };
    }
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  const baseBackoffMs = options.baseBackoffMs ?? 250;

  const body =
    config.grant === 'refresh_token'
      ? new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: config.refreshToken,
        }).toString()
      : new URLSearchParams({
          grant_type: 'client_credentials',
        }).toString();

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await fetchWithTimeout(
        fetchImpl,
        REDDIT_TOKEN_URL,
        {
          method: 'POST',
          headers: {
            Authorization: toBasicAuth(config.clientId, config.clientSecret),
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': config.userAgent,
            Accept: 'application/json',
          },
          body,
        },
        timeoutMs
      );

      const rateLimit = extractRateLimitHeaders(response.headers);

      if (response.status === 401) {
        return {
          ok: false,
          code: 'http_401',
          status: 401,
          message: 'Pengesahan Reddit OAuth ditolak (HTTP 401). Semak Client ID/Secret/Refresh Token.',
          retryAfterSeconds: null,
        };
      }

      if (response.status === 403) {
        await writeRedditCooldown(kv, 900, 'token_http_403');
        return {
          ok: false,
          code: 'http_403',
          status: 403,
          message: 'Akses ke endpoint token Reddit OAuth ditolak (HTTP 403).',
          retryAfterSeconds: 900,
        };
      }

      if (response.status === 429) {
        const wait = rateLimit.retryAfterSeconds ?? rateLimit.resetSeconds ?? 300;
        const clamped = await writeRedditCooldown(kv, wait, 'token_http_429');
        return {
          ok: false,
          code: 'http_429',
          status: 429,
          message: `Had kadar Reddit OAuth dicapai (HTTP 429). Cuba semula selepas ${clamped}s.`,
          retryAfterSeconds: clamped,
        };
      }

      if (response.status >= 500) {
        if (attempt < maxRetries) {
          await sleep(baseBackoffMs * 2 ** attempt);
          continue;
        }
        await writeRedditCooldown(kv, 180, `token_http_${response.status}`);
        return {
          ok: false,
          code: 'http_5xx',
          status: response.status,
          message: `Pelayan OAuth Reddit bermasalah (HTTP ${response.status}).`,
          retryAfterSeconds: 180,
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          code: 'upstream_error',
          status: response.status,
          message: `Permintaan token Reddit OAuth gagal (HTTP ${response.status}).`,
          retryAfterSeconds: null,
        };
      }

      const rawText = await response.text();
      if (isBlockedPayloadText(rawText)) {
        await writeRedditCooldown(kv, 900, 'token_blocked_response');
        return {
          ok: false,
          code: 'http_403',
          status: 403,
          message: 'Respons token Reddit OAuth disekat oleh keselamatan rangkaian.',
          retryAfterSeconds: 900,
        };
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        return {
          ok: false,
          code: 'invalid_response',
          status: response.status,
          message: 'Respons token Reddit OAuth bukan JSON yang sah.',
          retryAfterSeconds: null,
        };
      }

      if (typeof parsed.error === 'string') {
        return {
          ok: false,
          code: 'http_401',
          status: 401,
          message: sanitizeMessage(`Ralat Reddit OAuth: ${parsed.error}`, config),
          retryAfterSeconds: null,
        };
      }

      const accessToken = typeof parsed.access_token === 'string' ? parsed.access_token.trim() : '';
      const expiresIn =
        typeof parsed.expires_in === 'number' && Number.isFinite(parsed.expires_in)
          ? parsed.expires_in
          : 3600;
      if (!accessToken) {
        return {
          ok: false,
          code: 'invalid_response',
          status: response.status,
          message: 'Respons token Reddit OAuth tidak mengandungi access_token.',
          retryAfterSeconds: null,
        };
      }

      const token: CachedRedditToken = {
        access_token: accessToken,
        token_type: typeof parsed.token_type === 'string' ? parsed.token_type : 'bearer',
        scope: typeof parsed.scope === 'string' ? parsed.scope : null,
        expires_at_ms: (options.nowMs ?? Date.now()) + expiresIn * 1000,
        grant: config.grant,
      };
      await writeCachedToken(kv, token, expiresIn);
      return { ok: true, token, fromCache: false };
    } catch (error) {
      const isAbort = error instanceof Error && error.name === 'AbortError';
      if (attempt < maxRetries) {
        await sleep(baseBackoffMs * 2 ** attempt);
        continue;
      }
      return {
        ok: false,
        code: isAbort ? 'timeout' : 'upstream_error',
        status: null,
        message: isAbort
          ? 'Permintaan token Reddit OAuth tamat masa (timeout).'
          : sanitizeMessage(`Ralat rangkaian token Reddit OAuth: ${String(error)}`, config),
        retryAfterSeconds: null,
      };
    }
  }

  return {
    ok: false,
    code: 'upstream_error',
    status: null,
    message: 'Permintaan token Reddit OAuth gagal selepas cubaan semula.',
    retryAfterSeconds: null,
  };
}

/**
 * Panggil endpoint `https://oauth.reddit.com` secara sah dengan:
 *   - semakan cooldown KV (elak permintaan berulang ketika rate-limited)
 *   - muat semula token sekali sahaja pada HTTP 401
 *   - tiada retry membuta tuli pada HTTP 403 / 429
 *   - exponential backoff terhad pada HTTP 5xx dan timeout
 */
export async function fetchRedditOAuthJson<T>(
  pathWithQuery: string,
  env: Env,
  kv?: KVNamespace,
  options: RequestOptions = {}
): Promise<RedditFetchResult<T>> {
  const config = resolveRedditOAuthConfig(env);
  if (!config.configured || !config.grant) {
    return {
      ok: false,
      code: 'missing_credentials',
      status: null,
      message: `Kredensial Reddit OAuth belum dikonfigurasi (${config.missingSecrets.join(', ')}).`,
      retryAfterSeconds: null,
      missingSecrets: config.missingSecrets,
    };
  }

  const nowMs = options.nowMs ?? Date.now();
  const cooldownUntil = await readRedditCooldownUntil(kv);
  if (cooldownUntil > nowMs) {
    const remainingSec = Math.ceil((cooldownUntil - nowMs) / 1000);
    return {
      ok: false,
      code: 'http_429',
      status: 429,
      message: `Permintaan Reddit ditangguhkan sementara (cooldown ${remainingSec}s).`,
      retryAfterSeconds: remainingSec,
    };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  const baseBackoffMs = options.baseBackoffMs ?? 250;
  const url = `${REDDIT_OAUTH_BASE}${pathWithQuery.startsWith('/') ? '' : '/'}${pathWithQuery}`;

  let refreshedAfter401 = false;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const tokenResult = await getRedditAccessToken(env, kv, {
      ...options,
      forceRefreshToken: refreshedAfter401,
    });
    if (!tokenResult.ok) {
      return {
        ok: false,
        code: tokenResult.code,
        status: tokenResult.status,
        message: tokenResult.message,
        retryAfterSeconds: tokenResult.retryAfterSeconds,
        ...(tokenResult.missingSecrets ? { missingSecrets: tokenResult.missingSecrets } : {}),
      };
    }

    try {
      const response = await fetchWithTimeout(
        fetchImpl,
        url,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${tokenResult.token.access_token}`,
            'User-Agent': config.userAgent,
            Accept: 'application/json',
          },
        },
        timeoutMs
      );

      const rateLimit = extractRateLimitHeaders(response.headers);

      if (response.status === 401) {
        if (!refreshedAfter401) {
          refreshedAfter401 = true;
          await invalidateRedditAccessToken(kv);
          continue;
        }
        return {
          ok: false,
          code: 'http_401',
          status: 401,
          message: 'Access token Reddit OAuth ditolak (HTTP 401) selepas penyegaran semula.',
          retryAfterSeconds: null,
          rateLimit,
        };
      }

      if (response.status === 403) {
        await writeRedditCooldown(kv, 900, 'api_http_403');
        return {
          ok: false,
          code: 'http_403',
          status: 403,
          message: 'Akses Reddit OAuth API disekat atau tidak dibenarkan (HTTP 403). Semak scope "read" dan status aplikasi.',
          retryAfterSeconds: 900,
          rateLimit,
        };
      }

      if (response.status === 429) {
        const wait = rateLimit.retryAfterSeconds ?? rateLimit.resetSeconds ?? 300;
        const clamped = await writeRedditCooldown(kv, wait, 'api_http_429');
        return {
          ok: false,
          code: 'http_429',
          status: 429,
          message: `Had kadar Reddit OAuth dicapai (HTTP 429). Cuba semula selepas ${clamped}s.`,
          retryAfterSeconds: clamped,
          rateLimit,
        };
      }

      if (response.status >= 500) {
        if (attempt < maxRetries) {
          await sleep(baseBackoffMs * 2 ** attempt);
          continue;
        }
        await writeRedditCooldown(kv, 180, `api_http_${response.status}`);
        return {
          ok: false,
          code: 'http_5xx',
          status: response.status,
          message: `Reddit OAuth API mengalami ralat pelayan (HTTP ${response.status}).`,
          retryAfterSeconds: 180,
          rateLimit,
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          code: 'upstream_error',
          status: response.status,
          message: `Permintaan Reddit OAuth gagal (HTTP ${response.status}).`,
          retryAfterSeconds: null,
          rateLimit,
        };
      }

      const contentType = (response.headers.get('Content-Type') ?? '').toLowerCase();
      const rawText = await response.text();

      if (isBlockedPayloadText(rawText) || (contentType && !contentType.includes('json'))) {
        await writeRedditCooldown(kv, 900, 'api_non_json_or_blocked');
        return {
          ok: false,
          code: 'invalid_response',
          status: response.status,
          message: 'Respons Reddit bukan JSON yang sah (mungkin halaman sekatan rangkaian).',
          retryAfterSeconds: 900,
          rateLimit,
        };
      }

      let data: T;
      try {
        data = JSON.parse(rawText) as T;
      } catch {
        return {
          ok: false,
          code: 'invalid_response',
          status: response.status,
          message: 'Gagal menghurai respons JSON daripada Reddit OAuth API.',
          retryAfterSeconds: null,
          rateLimit,
        };
      }

      // Hormati header rate limit proaktif jika baki sangat rendah
      if (rateLimit.remaining !== null && rateLimit.remaining <= 1 && rateLimit.resetSeconds) {
        await writeRedditCooldown(kv, Math.min(rateLimit.resetSeconds, 120), 'api_low_remaining');
      }

      return {
        ok: true,
        data,
        status: response.status,
        rateLimit,
        grant: tokenResult.token.grant,
      };
    } catch (error) {
      const isAbort = error instanceof Error && error.name === 'AbortError';
      if (attempt < maxRetries) {
        await sleep(baseBackoffMs * 2 ** attempt);
        continue;
      }
      return {
        ok: false,
        code: isAbort ? 'timeout' : 'upstream_error',
        status: null,
        message: isAbort
          ? 'Permintaan Reddit OAuth API tamat masa (timeout).'
          : sanitizeMessage(
              `Ralat rangkaian Reddit OAuth API: ${String(error)}`,
              config,
              tokenResult.token.access_token
            ),
        retryAfterSeconds: null,
      };
    }
  }

  return {
    ok: false,
    code: 'upstream_error',
    status: null,
    message: 'Permintaan Reddit OAuth API gagal selepas cubaan semula.',
    retryAfterSeconds: null,
  };
}
