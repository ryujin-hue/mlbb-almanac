import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ADVANCE_SERVER_KEY,
  fetchAdvanceServerNotes,
  parseAdvancePatchNotes,
  readAdvanceServer,
  readOfficialAdvanceFallback,
  writeAdvanceServer,
} from '../src/lib/advance-server.ts';
import { PATCH_NOTES_KEY } from '../src/lib/patch-notes.ts';
import {
  __resetRedditOAuthMemory,
  fetchRedditOAuthJson,
  getRedditAccessToken,
  isBlockedPayloadText,
  resolveRedditOAuthConfig,
} from '../src/lib/reddit-oauth.ts';
import type { Env } from '../src/types';

class FakeKv {
  private map = new Map<string, string>();

  async get(key: string, type?: string): Promise<unknown> {
    const raw = this.map.get(key);
    if (raw === undefined) return null;
    return type === 'json' ? JSON.parse(raw) : raw;
  }

  async put(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.map.delete(key);
  }
}

function jsonRes(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

const OAUTH_ENV: Env = {
  REDDIT_CLIENT_ID: 'test-client-id-1234',
  REDDIT_CLIENT_SECRET: 'test-client-secret-5678',
};

const REFRESH_ENV: Env = {
  ...OAUTH_ENV,
  REDDIT_REFRESH_TOKEN: 'test-refresh-token-9999',
};

test('resolveRedditOAuthConfig reports missing secret names without leaking values', () => {
  const empty = resolveRedditOAuthConfig({});
  assert.equal(empty.configured, false);
  assert.deepEqual(empty.missingSecrets, ['REDDIT_CLIENT_ID', 'REDDIT_CLIENT_SECRET']);

  const partial = resolveRedditOAuthConfig({ REDDIT_CLIENT_ID: 'id-only' });
  assert.equal(partial.configured, false);
  assert.deepEqual(partial.missingSecrets, ['REDDIT_CLIENT_SECRET']);

  const appOnly = resolveRedditOAuthConfig(OAUTH_ENV);
  assert.equal(appOnly.configured, true);
  assert.equal(appOnly.grant, 'client_credentials');

  const refresh = resolveRedditOAuthConfig(REFRESH_ENV);
  assert.equal(refresh.configured, true);
  assert.equal(refresh.grant, 'refresh_token');
});

test('getRedditAccessToken caches token in KV and refreshes when expired', async () => {
  __resetRedditOAuthMemory();
  const kv = new FakeKv() as unknown as KVNamespace;
  let calls = 0;

  const mockFetch: typeof fetch = async (url, init) => {
    calls += 1;
    assert.equal(String(url), 'https://www.reddit.com/api/v1/access_token');
    assert.equal(init?.method, 'POST');
    assert.ok(String(new Headers(init?.headers).get('Authorization')).startsWith('Basic '));
    assert.equal(String(init?.body), 'grant_type=client_credentials');
    return jsonRes({ access_token: `tok-${calls}`, token_type: 'bearer', expires_in: 3600, scope: 'read' });
  };

  const t0 = Date.now();
  const first = await getRedditAccessToken(OAUTH_ENV, kv, { fetchImpl: mockFetch, nowMs: t0 });
  assert.equal(first.ok, true);
  if (first.ok) {
    assert.equal(first.fromCache, false);
    assert.equal(first.token.access_token, 'tok-1');
  }

  // Second call within TTL uses cache -> no extra HTTP request
  const second = await getRedditAccessToken(OAUTH_ENV, kv, { fetchImpl: mockFetch, nowMs: t0 + 60_000 });
  assert.equal(second.ok, true);
  if (second.ok) {
    assert.equal(second.fromCache, true);
    assert.equal(second.token.access_token, 'tok-1');
  }
  assert.equal(calls, 1);

  // Near expiry -> refreshes automatically
  const third = await getRedditAccessToken(OAUTH_ENV, kv, { fetchImpl: mockFetch, nowMs: t0 + 3550_000 });
  assert.equal(third.ok, true);
  if (third.ok) {
    assert.equal(third.fromCache, false);
    assert.equal(third.token.access_token, 'tok-2');
  }
  assert.equal(calls, 2);
});

test('getRedditAccessToken supports refresh_token grant without leaking secrets', async () => {
  __resetRedditOAuthMemory();
  const kv = new FakeKv() as unknown as KVNamespace;

  const mockFetch: typeof fetch = async (_url, init) => {
    const body = String(init?.body ?? '');
    assert.ok(body.includes('grant_type=refresh_token'));
    assert.ok(body.includes('refresh_token=test-refresh-token-9999'));
    return jsonRes({ error: 'invalid_grant test-client-secret-5678' }, 200);
  };

  const res = await getRedditAccessToken(REFRESH_ENV, kv, { fetchImpl: mockFetch });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.code, 'http_401');
    assert.equal(res.message.includes('test-client-secret-5678'), false);
    assert.equal(res.message.includes('[REDACTED]'), true);
  }
});

test('fetchRedditOAuthJson handles HTTP 401 by refreshing token once and retrying once', async () => {
  __resetRedditOAuthMemory();
  const kv = new FakeKv() as unknown as KVNamespace;
  let tokenCalls = 0;
  let apiCalls = 0;

  const mockFetch: typeof fetch = async (url, init) => {
    if (String(url).includes('/api/v1/access_token')) {
      tokenCalls += 1;
      return jsonRes({ access_token: `tok-${tokenCalls}`, token_type: 'bearer', expires_in: 3600 });
    }
    apiCalls += 1;
    const auth = new Headers(init?.headers).get('Authorization');
    if (apiCalls === 1) {
      assert.equal(auth, 'Bearer tok-1');
      return new Response('Unauthorized', { status: 401 });
    }
    assert.equal(auth, 'Bearer tok-2');
    return jsonRes({ ok: true, value: 42 }, 200, { 'x-ratelimit-remaining': '99', 'x-ratelimit-reset': '60' });
  };

  const res = await fetchRedditOAuthJson<{ ok: boolean; value: number }>('/r/MobileLegendsGame/search', OAUTH_ENV, kv, {
    fetchImpl: mockFetch,
    baseBackoffMs: 1,
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.value, 42);
    assert.equal(res.rateLimit.remaining, 99);
  }
  assert.equal(tokenCalls, 2);
  assert.equal(apiCalls, 2);
});

test('fetchRedditOAuthJson handles HTTP 403 without retrying or bypassing', async () => {
  __resetRedditOAuthMemory();
  const kv = new FakeKv() as unknown as KVNamespace;
  let apiCalls = 0;

  const mockFetch: typeof fetch = async (url) => {
    if (String(url).includes('/api/v1/access_token')) {
      return jsonRes({ access_token: 'valid-token', token_type: 'bearer', expires_in: 3600 });
    }
    apiCalls += 1;
    return new Response("You've been blocked by network security", { status: 403 });
  };

  const res = await fetchRedditOAuthJson('/r/MobileLegendsGame/search', OAUTH_ENV, kv, {
    fetchImpl: mockFetch,
    maxRetries: 2,
    baseBackoffMs: 1,
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.code, 'http_403');
    assert.equal(res.status, 403);
  }
  assert.equal(apiCalls, 1, '403 must not retry blindly');
});

test('fetchRedditOAuthJson handles HTTP 429 and enforces KV cooldown', async () => {
  __resetRedditOAuthMemory();
  const kv = new FakeKv() as unknown as KVNamespace;
  let apiCalls = 0;

  const mockFetch: typeof fetch = async (url) => {
    if (String(url).includes('/api/v1/access_token')) {
      return jsonRes({ access_token: 'valid-token', token_type: 'bearer', expires_in: 3600 });
    }
    apiCalls += 1;
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': '120' },
    });
  };

  const first = await fetchRedditOAuthJson('/r/MobileLegendsGame/search', OAUTH_ENV, kv, {
    fetchImpl: mockFetch,
    baseBackoffMs: 1,
  });
  assert.equal(first.ok, false);
  if (!first.ok) {
    assert.equal(first.code, 'http_429');
    assert.equal(first.retryAfterSeconds, 120);
  }
  assert.equal(apiCalls, 1);

  // Subsequent request during cooldown must NOT call Reddit again
  const second = await fetchRedditOAuthJson('/r/MobileLegendsGame/search', OAUTH_ENV, kv, {
    fetchImpl: mockFetch,
    baseBackoffMs: 1,
  });
  assert.equal(second.ok, false);
  if (!second.ok) {
    assert.equal(second.code, 'http_429');
  }
  assert.equal(apiCalls, 1, 'cooldown must prevent repeated Reddit calls');
});

test('fetchRedditOAuthJson retries HTTP 500 with bounded backoff and returns http_5xx', async () => {
  __resetRedditOAuthMemory();
  const kv = new FakeKv() as unknown as KVNamespace;
  let apiCalls = 0;

  const mockFetch: typeof fetch = async (url) => {
    if (String(url).includes('/api/v1/access_token')) {
      return jsonRes({ access_token: 'valid-token', token_type: 'bearer', expires_in: 3600 });
    }
    apiCalls += 1;
    return new Response('Server Error', { status: 500 });
  };

  const res = await fetchRedditOAuthJson('/r/MobileLegendsGame/search', OAUTH_ENV, kv, {
    fetchImpl: mockFetch,
    maxRetries: 2,
    baseBackoffMs: 1,
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.code, 'http_5xx');
    assert.equal(res.status, 500);
  }
  assert.equal(apiCalls, 3, 'initial attempt + 2 retries');
});

test('block HTML payloads are never parsed or served as Advance Server patch notes', async () => {
  const blockedText = "<html><body>You've been blocked by network security.</body></html>";
  assert.equal(isBlockedPayloadText(blockedText), true);

  const parsed = parseAdvancePatchNotes(blockedText, { title: 'Patch 2.2.40' });
  assert.equal(parsed.available, false);
  assert.equal(parsed.last_error_code, 'blocked_content');
  assert.equal(parsed.changes.length, 0);

  const kv = new FakeKv() as unknown as KVNamespace;
  await kv.put(
    ADVANCE_SERVER_KEY,
    JSON.stringify({
      available: true,
      experimental: true,
      source: 'old',
      source_url: '',
      fetched_at: new Date().toISOString(),
      raw_excerpt: "You've been blocked by network security",
      changes: [],
      recent_posts: [],
    })
  );
  assert.equal(await readAdvanceServer(kv), null);
});

test('fetchAdvanceServerNotes returns honest missing_credentials without hitting network', async () => {
  __resetRedditOAuthMemory();
  const kv = new FakeKv() as unknown as KVNamespace;
  let called = false;

  const mockFetch: typeof fetch = async () => {
    called = true;
    throw new Error('must not call network without credentials');
  };

  const res = await fetchAdvanceServerNotes({}, kv, { fetchImpl: mockFetch });
  assert.equal(called, false);
  assert.equal(res.available, false);
  assert.equal(res.oauth_configured, false);
  assert.equal(res.last_error_code, 'missing_credentials');
  assert.deepEqual(res.missing_secrets, ['REDDIT_CLIENT_ID', 'REDDIT_CLIENT_SECRET']);
});

test('writeAdvanceServer preserves valid cache and never writes unavailable payloads', async () => {
  const kv = new FakeKv() as unknown as KVNamespace;
  const valid = parseAdvancePatchNotes('### **Alucard** (↑)\n- Damage increased from 100 to 120.', {
    title: 'Patch Notes 2.2.40 Adv. Server',
    oauthConfigured: true,
  });
  await writeAdvanceServer(kv, valid);

  // Attempting to write an unavailable payload must NOT overwrite valid cache
  await writeAdvanceServer(kv, {
    ...valid,
    available: false,
    data_status: 'unavailable',
    changes: [],
  });

  const cached = await readAdvanceServer(kv);
  assert.ok(cached);
  assert.equal(cached.available, true);
  assert.equal(cached.patch_version, '2.2.40');
});

test('readOfficialAdvanceFallback extracts Advance Server article from cached MLBB Hub notes', async () => {
  const kv = new FakeKv() as unknown as KVNamespace;
  await kv.put(
    PATCH_NOTES_KEY,
    JSON.stringify({
      available: true,
      source: 'MLBB Hub (mlbbhub.com)',
      source_url: 'https://mlbbhub.com/patch-notes/',
      fetched_at: new Date().toISOString(),
      count: 1,
      articles: [
        {
          version: '2.2.40',
          title: 'MLBB Advance Server Patch 2.2.40 Notes',
          url: 'https://mlbbhub.com/patch-notes/advance/2.2.40',
          published_at: '2026-12-28T00:00:00.000Z',
          summary: 'Buffs and revamps.',
          image: null,
          blocks: [
            { kind: 'h', text: 'Alucard (↑)' },
            { kind: 'p', text: 'Passive damage increased from 1.5x to 1.65x.' },
          ],
        },
      ],
    })
  );

  const fallback = await readOfficialAdvanceFallback(kv, false, ['REDDIT_CLIENT_ID', 'REDDIT_CLIENT_SECRET']);
  assert.ok(fallback);
  assert.equal(fallback.available, true);
  assert.equal(fallback.source_type, 'mlbb_official_fallback');
  assert.equal(fallback.patch_version, '2.2.40');
  assert.equal(fallback.changes[0]?.category, 'BUFF');
});
