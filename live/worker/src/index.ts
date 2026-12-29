import { fetchUpstreamBundle } from './lib/fetch-upstream';
import { applyOfficialRankOverlay, fetchOfficialRankRates } from './lib/fetch-rank-portal';
import { handleAudioAsset, isAudioPath } from './lib/audio-range';
import { normalizeBundleToDataset } from './lib/normalize';
import { nextCronUtcIso, toIsoNow } from './lib/time';
import {
  computeDatasetHash,
  findSnapshotForDaysAgo,
  oldestSnapshotAgeDays,
  readDataset,
  readDatasetHash,
  readIndex,
  readMeta,
  readSnapshot,
  writeDataset,
  writeDatasetHash,
  writeMeta,
} from './lib/store';
import { buildMetaMovers, computeDeltas, toSlimHeroes } from './lib/deltas';
import {
  fetchPatchNotes,
  isPatchNotesStale,
  readPatchNotes,
  writePatchNotes,
} from './lib/patch-notes';
import {
  isAdvanceServerStale,
  markPayloadStatus,
  parseAdvancePatchNotes,
  readAdvanceServer,
  readOfficialAdvanceFallback,
  writeAdvanceServer,
} from './lib/advance-server';
import { fetchMlbbHubAdvanceNotes } from './lib/mlbbhub-advance';
import {
  addSkinSurvey,
  deleteSkinSurvey,
  fetchSkinsAndEvents,
  isSkinsCacheStale,
  readSkinSurveys,
  readSkinsCache,
  validateSkinSurveyInput,
  writeSkinsCache,
} from './lib/skins';
import { fetchTournaments, readTournaments, writeTournaments } from './lib/tournaments';
import { authorizeRefresh } from './lib/refresh-auth';
import { buildHeroTrend, counterEdgesOf } from './lib/hero-trend';
import type { Env, RuntimeMeta } from './types';

const SOURCE_NAME = 'MLBBDex GitHub mirror';
const OFFICIAL_SOURCE_NAME = 'mobilelegends.com/rank + MLBBDex mirror';
const CRON_INTERVAL_HOURS = 4;
const CRON_SCHEDULE = `0 */${CRON_INTERVAL_HOURS} * * *`;

function parseCacheSeconds(env: Env): number {
  const value = Number(env.DATA_CACHE_SECONDS ?? '300');
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 300;
}

function corsOrigin(request: Request, env: Env): string {
  const allowed = env.ALLOWED_ORIGIN?.trim();
  if (!allowed) return '*';

  const origin = request.headers.get('Origin')?.trim();
  if (origin && origin === allowed) return origin;
  return allowed;
}

function jsonResponse(body: unknown, status: number, request: Request, env: Env, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Access-Control-Allow-Origin', corsOrigin(request, env));
  headers.set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Refresh-Token');

  return new Response(JSON.stringify(body, null, 2), { status, headers });
}

function preflight(request: Request, env: Env): Response {
  const headers = new Headers();
  headers.set('Access-Control-Allow-Origin', corsOrigin(request, env));
  headers.set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Refresh-Token');
  return new Response(null, { status: 204, headers });
}

function buildBootMeta(_env: Env): RuntimeMeta {
  return {
    status: 'bootstrapping',
    source: SOURCE_NAME,
    patch: null,
    totalHeroes: 0,
    lastUpdated: null,
    lastAttemptAt: null,
    nextUpdateAt: nextCronUtcIso(CRON_INTERVAL_HOURS),
    scheduleUtc: CRON_SCHEDULE,
    lastError: null,
  };
}

async function refreshDataset(
  env: Env,
  trigger: string
): Promise<RuntimeMeta & { skipped?: boolean; hash?: string }> {
  const now = toIsoNow();
  const previousMeta = await readMeta(env.MLBB_KV);

  try {
    const upstreamBase = env.UPSTREAM_BASE_URL?.trim();
    // Semak portal rasmi mobilelegends.com/rank dahulu sambil menarik metadata MLBBDex
    const [officialResult, bundle] = await Promise.all([
      fetchOfficialRankRates(),
      fetchUpstreamBundle(upstreamBase),
    ]);
    const payload = normalizeBundleToDataset(
      bundle,
      upstreamBase || 'https://raw.githubusercontent.com/achedon12/mlbb/develop'
    );
    const overlay = applyOfficialRankOverlay(payload, officialResult);
    const activeSource = overlay.applied ? OFFICIAL_SOURCE_NAME : SOURCE_NAME;

    // Smart diffing: hanya tulis ke KV apabila hash kandungan sebenar berubah
    const nextHash = await computeDatasetHash(payload);
    const [previousHash, existingDataset] = await Promise.all([
      readDatasetHash(env.MLBB_KV),
      readDataset(env.MLBB_KV),
    ]);

    if (existingDataset && previousHash && previousHash === nextHash) {
      const unchangedMeta: RuntimeMeta = {
        status: 'live',
        source: previousMeta?.source ?? activeSource,
        patch: previousMeta?.patch ?? payload.manifest.game_patch,
        totalHeroes: previousMeta?.totalHeroes ?? payload.manifest.counts.heroes,
        lastUpdated: previousMeta?.lastUpdated ?? existingDataset.storedAt,
        lastAttemptAt: now,
        nextUpdateAt: nextCronUtcIso(CRON_INTERVAL_HOURS),
        scheduleUtc: CRON_SCHEDULE,
        lastError: null,
      };
      if (previousMeta?.status !== 'live' || previousMeta?.lastError) {
        await writeMeta(env.MLBB_KV, unchangedMeta);
      }
      console.log(`[refresh] skipped (unchanged hash) trigger=${trigger} hash=${nextHash.slice(0, 12)}`);
      return { ...unchangedMeta, skipped: true, hash: nextHash };
    }

    await writeDataset(env.MLBB_KV, payload, now);
    await writeDatasetHash(env.MLBB_KV, nextHash);

    const meta: RuntimeMeta = {
      status: 'live',
      source: activeSource,
      patch: payload.manifest.game_patch,
      totalHeroes: payload.manifest.counts.heroes,
      lastUpdated: now,
      lastAttemptAt: now,
      nextUpdateAt: nextCronUtcIso(CRON_INTERVAL_HOURS),
      scheduleUtc: CRON_SCHEDULE,
      lastError: null,
    };

    await writeMeta(env.MLBB_KV, meta);
    console.log(
      `[refresh] success trigger=${trigger} source="${activeSource}" official_overlay=${overlay.updated} heroes=${meta.totalHeroes} hash=${nextHash.slice(0, 12)}`
    );
    return { ...meta, skipped: false, hash: nextHash };
  } catch (error) {
    const stale = previousMeta?.lastUpdated ? 'stale' : 'error';
    const fallback: RuntimeMeta = {
      status: stale,
      source: previousMeta?.source ?? SOURCE_NAME,
      patch: previousMeta?.patch ?? null,
      totalHeroes: previousMeta?.totalHeroes ?? 0,
      lastUpdated: previousMeta?.lastUpdated ?? null,
      lastAttemptAt: now,
      nextUpdateAt: nextCronUtcIso(CRON_INTERVAL_HOURS),
      scheduleUtc: CRON_SCHEDULE,
      lastError: String(error),
    };

    await writeMeta(env.MLBB_KV, fallback);
    console.error(`[refresh] failed trigger=${trigger}`, error);
    throw error;
  }
}

async function handleGetMeta(request: Request, env: Env): Promise<Response> {
  const meta = (await readMeta(env.MLBB_KV)) ?? buildBootMeta(env);
  return jsonResponse(meta, 200, request, env, {
    'Cache-Control': 'no-store',
  });
}

async function handleGetDataset(request: Request, env: Env): Promise<Response> {
  let stored = await readDataset(env.MLBB_KV);

  if (!stored) {
    try {
      await refreshDataset(env, 'read-through');
      stored = await readDataset(env.MLBB_KV);
    } catch (error) {
      return jsonResponse(
        {
          error: 'dataset_unavailable',
          message: String(error),
        },
        503,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }
  }

  if (!stored) {
    return jsonResponse(
      {
        error: 'dataset_unavailable',
        message: 'No dataset available in KV yet.',
      },
      503,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  const cacheSeconds = parseCacheSeconds(env);
  return jsonResponse(
    {
      ...stored.payload,
      runtime: {
        storedAt: stored.storedAt,
      },
    },
    200,
    request,
    env,
    {
      // stale-while-revalidate: client boleh pakai data lama sebentar sambil
      // mengambil versi baru di belakang layar.
      'Cache-Control': `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}, stale-while-revalidate=3600`,
    }
  );
}

/**
 * Daftar versi snapshot yang tersedia. Client memakainya untuk menampilkan
 * "versi data" dan untuk memilih dua snapshot yang dibandingkan.
 */
async function handleGetSnapshots(request: Request, env: Env): Promise<Response> {
  const index = await readIndex(env.MLBB_KV);
  return jsonResponse(index, 200, request, env, {
    'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600',
  });
}

/**
 * Delta / Meta Movers antara snapshot terkini dan snapshot ~N hari lalu.
 *
 *   GET /api/deltas?window=7d&threshold=0.5
 *
 * `window` bisa 1d / 7d / 30d. Perhitungan di edge supaya client tidak
 * perlu menarik dua dataset penuh untuk dibandingkan sendiri.
 */
/**
 * Patch notes MLBB Hub. Cache di KV; kalau lapuk, semak semula di
 * belakang (stale-while-revalidate) supaya halaman tidak pernah menunggu
 * jaringan luar.
 */
async function handleGetPatchNotes(request: Request, env: Env): Promise<Response> {
  const cached = await readPatchNotes(env.MLBB_KV);

  // Jangan biarkan cache kosong (available=false) menjadi kekal. Cuba sumber
  // sekali lagi pada request seterusnya; hanya simpan payload yang ada artikel.
  if (cached && !cached.available) {
    try {
      const fresh = await fetchPatchNotes();
      if (fresh.available) await writePatchNotes(env.MLBB_KV, fresh);
      return jsonResponse(fresh, 200, request, env, {
        'Cache-Control': fresh.available ? 'public, max-age=300' : 'no-store',
      });
    } catch (error) {
      return jsonResponse(
        { ...cached, message: String(error).slice(0, 160) },
        200,
        request,
        env,
        { 'Cache-Control': 'no-store' }
      );
    }
  }

  if (cached && !(await isPatchNotesStale(cached))) {
    return jsonResponse(cached, 200, request, env, { 'Cache-Control': 'public, max-age=600' });
  }

  if (cached) {
    // Ada data lama yang sah - pulangkan serta segarkan di belakang.
    void refreshPatchNotes(env).catch(() => undefined);
    return jsonResponse(cached, 200, request, env, { 'Cache-Control': 'public, max-age=300' });
  }

  try {
    const fresh = await fetchPatchNotes();
    // Cache hanya data yang benar-benar mengandungi artikel.
    if (fresh.available) await writePatchNotes(env.MLBB_KV, fresh);
    return jsonResponse(fresh, 200, request, env, {
      'Cache-Control': fresh.available ? 'public, max-age=300' : 'no-store',
    });
  } catch (error) {
    return jsonResponse(
      {
        available: false,
        source: 'MLBB Hub (mlbbhub.com)',
        source_url: 'https://mlbbhub.com/news/',
        fetched_at: new Date().toISOString(),
        count: 0,
        articles: [],
        reason: 'upstream_error',
        message: String(error).slice(0, 160),
      },
      200,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }
}

async function refreshPatchNotes(env: Env): Promise<void> {
  const fresh = await fetchPatchNotes();
  if (fresh.available) await writePatchNotes(env.MLBB_KV, fresh);
}

/**
 * Nota patch Advance Server (kunci KV berasingan `advance_server_latest`).
 *
 * Keutamaan sumber:
 *   1. Cache KV segar (manual 24j, automatik 4j)
 *   2. MLBB Hub `/patch-notes/sitemap.xml` -> `/patch-notes/advanced/<version>`
 *      (sumber utama tanpa kunci, mematuhi robots.txt)
 *   3. Cache terakhir yang sah (`stale`) — tidak pernah ditimpa oleh ralat
 *   4. Sandaran artikel `/patch-notes/advanced/` daripada `mlbb:patch-notes:v3:latest`
 */
async function handleGetAdvanceServer(request: Request, env: Env): Promise<Response> {
  const cached = await readAdvanceServer(env.MLBB_KV);

  // Data manual segar atau cache masih segar -> layan terus tanpa hubungi upstream.
  if (cached && cached.available && !isAdvanceServerStale(cached)) {
    const status = cached.is_manual ? 'manual' : 'cached';
    return jsonResponse(markPayloadStatus(cached, status), 200, request, env, {
      'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=1800',
    });
  }

  // 1) Sumber utama: MLBB Hub Advance Server (publik, tiada kunci diperlukan)
  let hubErrorMessage: string | null = null;
  try {
    const hubFresh = await fetchMlbbHubAdvanceNotes();
    if (hubFresh.available) {
      await writeAdvanceServer(env.MLBB_KV, hubFresh);
      return jsonResponse(markPayloadStatus(hubFresh, 'fresh'), 200, request, env, {
        'Cache-Control': 'public, max-age=300, s-maxage=300',
      });
    }
    hubErrorMessage = hubFresh.message ?? 'MLBB Hub Advance Server tidak tersedia.';
  } catch (error) {
    hubErrorMessage = `MLBB Hub ralat: ${String(error).slice(0, 120)}`;
  }

  // 2) Sumber langsung gagal: kekalkan cache sah (stale)
  if (cached && cached.available) {
    return jsonResponse(
      markPayloadStatus(cached, cached.is_manual ? 'manual' : 'stale', {
        last_error_code: 'upstream_error',
        message: `${hubErrorMessage ?? 'Sumber Advance Server tidak tersedia.'} Memaparkan data simpanan terakhir yang sah.`,
      }),
      200,
      request,
      env,
      { 'Cache-Control': 'public, max-age=120, s-maxage=120' }
    );
  }

  // 3) Sandaran sekunder: artikel Advance daripada cache patch-notes sedia ada
  const fallback = await readOfficialAdvanceFallback(env.MLBB_KV);
  if (fallback) {
    return jsonResponse(
      markPayloadStatus(fallback, 'cached', {
        message: `${hubErrorMessage ?? 'Sumber langsung tidak tersedia.'} Menggunakan sandaran cache MLBB Hub.`,
      }),
      200,
      request,
      env,
      { 'Cache-Control': 'public, max-age=180, s-maxage=180' }
    );
  }

  return jsonResponse(
    {
      available: false,
      experimental: true,
      source: 'MLBB Hub (mlbbhub.com)',
      source_url: 'https://mlbbhub.com/patch-notes/sitemap.xml',
      source_type: 'none',
      data_status: 'unavailable',
      is_stale: false,
      fetched_at: new Date().toISOString(),
      patch_version: null,
      date: null,
      title: null,
      post_url: null,
      is_manual: false,
      count: 0,
      changes: [],
      recent_posts: [],
      last_error_code: 'upstream_error',
      reason: 'upstream_error',
      message:
        hubErrorMessage ??
        'Nota patch Advance Server tidak dapat dicapai buat masa ini. Pentadbir boleh menghantar nota melalui POST /api/advance-server/manual.',
    },
    200,
    request,
    env,
    { 'Cache-Control': 'no-store' }
  );
}

async function refreshAdvanceServer(env: Env): Promise<void> {
  const current = await readAdvanceServer(env.MLBB_KV);
  if (current && !isAdvanceServerStale(current)) return;

  const hubFresh = await fetchMlbbHubAdvanceNotes();
  if (hubFresh.available) {
    await writeAdvanceServer(env.MLBB_KV, hubFresh);
  }
}

async function handleGetSkins(request: Request, env: Env): Promise<Response> {
  const cached = await readSkinsCache(env.MLBB_KV);
  if (cached && !isSkinsCacheStale(cached)) {
    return jsonResponse(
      { ...cached, data_status: 'cached', is_stale: false },
      200,
      request,
      env,
      { 'Cache-Control': 'public, max-age=600, s-maxage=600, stale-while-revalidate=3600' }
    );
  }

  const fresh = await fetchSkinsAndEvents();
  if (fresh.available) {
    await writeSkinsCache(env.MLBB_KV, fresh);
    return jsonResponse(fresh, 200, request, env, {
      'Cache-Control': 'public, max-age=600, s-maxage=600',
    });
  }

  if (cached) {
    return jsonResponse(
      {
        ...cached,
        data_status: 'stale',
        is_stale: true,
        message: `${fresh.message ?? 'MLBBDex tidak tersedia.'} Memaparkan data simpanan terakhir yang sah.`,
      },
      200,
      request,
      env,
      { 'Cache-Control': 'public, max-age=180, s-maxage=180' }
    );
  }

  return jsonResponse(fresh, 200, request, env, { 'Cache-Control': 'no-store' });
}

async function refreshSkins(env: Env): Promise<void> {
  const cached = await readSkinsCache(env.MLBB_KV);
  if (cached && !isSkinsCacheStale(cached)) return;
  const fresh = await fetchSkinsAndEvents();
  if (fresh.available) await writeSkinsCache(env.MLBB_KV, fresh);
}

async function handleGetSkinSurveys(request: Request, env: Env): Promise<Response> {
  const payload = await readSkinSurveys(env.MLBB_KV);
  return jsonResponse(payload, 200, request, env, {
    'Cache-Control': 'no-store',
  });
}

async function handlePostSkinSurvey(request: Request, env: Env): Promise<Response> {
  const auth = authorizeRefresh(request, env);
  if (!auth.ok) {
    return jsonResponse(
      { error: auth.error, message: auth.message },
      auth.status,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: 'invalid_body', message: 'Badan JSON tidak sah.' },
      400,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  const validated = validateSkinSurveyInput(body);
  if (!validated.ok) {
    return jsonResponse(
      { error: 'validation_error', message: validated.message },
      400,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  const updated = await addSkinSurvey(env.MLBB_KV, validated.entry);
  return jsonResponse({ ok: true, entry: validated.entry, data: updated }, 200, request, env, {
    'Cache-Control': 'no-store',
  });
}

async function handleDeleteSkinSurvey(request: Request, env: Env): Promise<Response> {
  const auth = authorizeRefresh(request, env);
  if (!auth.ok) {
    return jsonResponse(
      { error: auth.error, message: auth.message },
      auth.status,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  const id = new URL(request.url).searchParams.get('id')?.trim() ?? '';
  if (!id) {
    return jsonResponse(
      { error: 'missing_id', message: 'Parameter ?id= wajib disertakan.' },
      400,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  const result = await deleteSkinSurvey(env.MLBB_KV, id);
  if (!result.deleted) {
    return jsonResponse(
      { error: 'not_found', message: `Survey "${id}" tidak ditemui.` },
      404,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  return jsonResponse({ ok: true, deleted: id, data: result.payload }, 200, request, env, {
    'Cache-Control': 'no-store',
  });
}

/**
 * Sandaran manual (Admin Webhook): POST /api/advance-server/manual
 * Dilindungi oleh `REFRESH_API_TOKEN` (atau `MANUAL_REFRESH_TOKEN`).
 */
async function handleManualAdvanceServer(request: Request, env: Env): Promise<Response> {
  const auth = authorizeRefresh(request, env);
  if (!auth.ok) {
    return jsonResponse(
      { error: auth.error, message: auth.message },
      auth.status,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  let rawText = '';
  let version: string | null = null;
  let date: string | null = null;
  let title: string | null = null;

  const contentType = (request.headers.get('Content-Type') ?? '').toLowerCase();
  try {
    if (contentType.includes('application/json')) {
      const body = (await request.json()) as {
        text?: unknown;
        raw?: unknown;
        notes?: unknown;
        version?: unknown;
        date?: unknown;
        title?: unknown;
      };
      rawText = String(body.text ?? body.raw ?? body.notes ?? '').trim();
      version = typeof body.version === 'string' ? body.version.trim() || null : null;
      date = typeof body.date === 'string' ? body.date.trim() || null : null;
      title = typeof body.title === 'string' ? body.title.trim() || null : null;
    } else {
      rawText = (await request.text()).trim();
    }
  } catch {
    return jsonResponse(
      { error: 'invalid_body', message: 'Badan request tidak sah.' },
      400,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  if (!rawText || rawText.length < 10) {
    return jsonResponse(
      {
        error: 'empty_notes',
        message: 'Hantar teks nota patch Advance Server mentah (sekurang-kurangnya 10 aksara).',
      },
      400,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  const parsed = parseAdvancePatchNotes(rawText, {
    title: title ?? 'Advance Server Patch Notes (Manual)',
    version,
    date,
    isManual: true,
    source: 'Manual Input (Admin)',
    sourceType: 'manual_admin',
    dataStatus: 'manual',
  });

  if (!parsed.available) {
    return jsonResponse(
      {
        error: parsed.last_error_code ?? 'invalid_notes',
        message: parsed.message ?? 'Teks nota patch tidak sah atau kelihatan seperti halaman sekatan.',
      },
      400,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  await writeAdvanceServer(env.MLBB_KV, parsed);

  return jsonResponse({ ok: true, data: parsed }, 200, request, env, {
    'Cache-Control': 'no-store',
  });
}

/**
 * Turnamen MLBB (PandaScore). Token datang daripada secret Worker.
 * Tanpa token, jawapan jujur: `available: false` + sebab.
 */
async function handleGetTournaments(request: Request, env: Env): Promise<Response> {
  const CACHE = { 'Cache-Control': 'public, max-age=600, s-maxage=600' };

  if (!env.PANDASCORE_API_TOKEN?.trim()) {
    const payload = await fetchTournaments(undefined);
    return jsonResponse(payload, 200, request, env, { 'Cache-Control': 'no-store' });
  }

  const cached = await readTournaments(env.MLBB_KV);
  if (cached && cached.available && Date.now() - new Date(cached.fetched_at).getTime() < 3600_000) {
    return jsonResponse(cached, 200, request, env, CACHE);
  }

  try {
    const fresh = await fetchTournaments(env.PANDASCORE_API_TOKEN);
    if (fresh.available) await writeTournaments(env.MLBB_KV, fresh);
    return jsonResponse(fresh, 200, request, env, CACHE);
  } catch (error) {
    return jsonResponse(
      {
        available: false,
        source: 'PandaScore',
        source_url: 'https://api.pandascore.co/mlbb/tournaments/upcoming',
        fetched_at: new Date().toISOString(),
        count: 0,
        tournaments: [],
        reason: 'upstream_error',
        message: String(error).slice(0, 160),
      },
      200,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }
}

async function handleGetDeltas(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const windowParam = (url.searchParams.get('window') ?? '7d').toLowerCase();
  const days = windowParam === '1d' ? 1 : windowParam === '30d' ? 30 : 7;

  // Ambang default 0.5. `Number(null)` menghasilkan 0 yang lolos
  // isFinite, jadi sebelumnya `?window=7d` tanpa threshold berakhir dengan
  // threshold 0 -> semua noise dianggap "rising". Parse eksplisit.
  const rawThreshold = url.searchParams.get('threshold');
  const parsedThreshold =
    rawThreshold === null || rawThreshold.trim() === '' ? Number.NaN : Number(rawThreshold);
  const threshold = Number.isFinite(parsedThreshold) ? parsedThreshold : undefined;
  const effectiveThreshold = threshold ?? 0.5;

  const CACHE = {
    'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600',
  };

  const current = await readDataset(env.MLBB_KV);
  if (!current) {
    return jsonResponse(
      { error: 'dataset_unavailable', message: 'Belum ada snapshot di KV.' },
      503,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  const index = await readIndex(env.MLBB_KV);
  const latestEntry = index.entries[0] ?? null;
  const currentVersion = latestEntry?.version ?? 'current';
  const currentMeasuredAt = current.payload.manifest?.rates_summary?.measured_at_utc ?? null;

  const emptyResponse = async (
    reason: string,
    message: string
  ): Promise<Response> =>
    jsonResponse(
      {
        available: false,
        reason,
        message,
        window: windowParam,
        threshold: effectiveThreshold,
        from: { version: 'none', measured_at_utc: null, stored_at: null },
        to: { version: currentVersion, measured_at_utc: currentMeasuredAt },
        actual_days: null,
        approximate: false,
        oldest_available_days: await oldestSnapshotAgeDays(env.MLBB_KV),
        rising: [],
        falling: [],
        steady: 0,
        new_heroes: [],
        deltas: [],
      },
      200,
      request,
      env,
      CACHE
    );

  const entry = await findSnapshotForDaysAgo(env.MLBB_KV, days);
  if (!entry) {
    // Bukan 404: "tidak ada riwayat" itu kondisi normal pada hari-hari
    // pertama. Client membaca flag-nya, bukan menebak dari status code.
    const oldest = await oldestSnapshotAgeDays(env.MLBB_KV);
    return emptyResponse(
      'no_history',
      oldest === null
        ? `Belum ada snapshot lama untuk window ${windowParam}. Butuh minimal 2 versi (satu per hari).`
        : `Snapshot tertua yang tersedia berumur ${oldest} hari, belum cukup untuk window ${windowParam}.`
    );
  }

  const previous = await readSnapshot(env.MLBB_KV, entry.version);
  if (!previous) {
    return emptyResponse('snapshot_expired', `Snapshot ${entry.version} sudah tidak ada.`);
  }

  // Berapa umur sebenarnya dari snapshot pembanding. Kalau jauh dari window
  // yang diminta, tandai `approximate` supaya UI bisa jujur mengatakannya.
  const latestAt = Date.parse(latestEntry?.stored_at ?? '');
  const entryAt = Date.parse(entry.stored_at);
  const actualDays =
    Number.isFinite(latestAt) && Number.isFinite(entryAt)
      ? Math.round(((latestAt - entryAt) / (24 * 60 * 60 * 1000)) * 10) / 10
      : null;

  const currentLike = {
    version: currentVersion,
    measured_at_utc: currentMeasuredAt,
    heroes: current.payload.heroes.heroes,
  };
  const previousLike = {
    version: entry.version,
    measured_at_utc: entry.measured_at_utc,
    heroes: previous.payload.heroes.heroes,
  };

  const movers = buildMetaMovers(currentLike, previousLike, {
    window: windowParam,
    ...(threshold === undefined ? {} : { threshold }),
  });

  return jsonResponse(
    {
      available: true,
      ...movers,
      actual_days: actualDays,
      approximate: actualDays !== null && Math.abs(actualDays - days) > 0.5,
      deltas: computeDeltas(currentLike, previousLike),
    },
    200,
    request,
    env,
    CACHE
  );
}

/**
 * Indeks hero ramping.
 *
 * Grid daftar hero cuma butuh identitas, role/lane, dan rate. Membawa
 * skills + counters + skins di payload daftar bikin respons ~1 MB; versi ini
 * memangkas ke puluhan KB. Detail hero diambil terpisah per-hero.
 *
 *   GET /api/heroes?rank=all|epic|legend|mythic|honor|glory
 */
async function handleGetHeroIndex(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const rank = url.searchParams.get('rank') ?? 'all';

  const stored = await readDataset(env.MLBB_KV);
  if (!stored) {
    return jsonResponse(
      { error: 'dataset_unavailable', message: 'Belum ada snapshot di KV.' },
      503,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  const heroes = toSlimHeroes(stored.payload.heroes.heroes as never, rank);
  const manifest = stored.payload.manifest;

  return jsonResponse(
    {
      heroes,
      manifest: {
        schema_version: manifest.schema_version,
        generated_at_utc: manifest.generated_at_utc,
        game_patch: manifest.game_patch,
        counts: manifest.counts,
        rates_summary: manifest.rates_summary ?? null,
        sources: manifest.sources,
        warnings: manifest.warnings,
      },
      runtime: { storedAt: stored.storedAt },
    },
    200,
    request,
    env,
    {
      'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600',
    }
  );
}

/**
 * Tren rate satu heroacross beberapa snapshot.
 *
 *   GET /api/hero-trend?id=alucard&limit=14
 *
 * Setiap snapshot KV mengandungi rate semua hero pada tarikhnya, jadi
 * siri win/pick/ban boleh dijurkan tanpa simpan data tambahan.
 */
async function handleGetHeroTrend(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const id = (url.searchParams.get('id') ?? '').trim();

  if (!id) {
    return jsonResponse(
      { error: 'missing_id', message: 'Parameter id wajib diisi.' },
      400,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  const rawLimit = Number(url.searchParams.get('limit'));
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(Math.floor(rawLimit), 2), 30)
    : 14;

  const index = await readIndex(env.MLBB_KV);
  const entries = index.entries.slice(0, limit);

  if (entries.length === 0) {
    return jsonResponse(
      {
        available: false,
        reason: 'no_snapshots',
        message: 'Belum ada snapshot di KV.',
        hero: id,
        points: [],
      },
      200,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  const snapshots = await Promise.all(
    entries.map((entry) => readSnapshot(env.MLBB_KV, entry.version))
  );
  const present = snapshots.filter((snapshot): snapshot is NonNullable<typeof snapshot> =>
    Boolean(snapshot)
  );

  const points = buildHeroTrend(present, id);

  return jsonResponse(
    {
      available: points.length > 0,
      reason: points.length > 0 ? undefined : 'hero_not_in_snapshots',
      hero: id,
      count: points.length,
      points,
    },
    200,
    request,
    env,
    {
      'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600',
    }
  );
}

/**
 * Matriks counter - "hero A menang lawan hero B".
 *
 *   GET /api/counters
 *
 * Draft simulator guna ini untuk mencadangkan counter kepada hero yang
 * dikunci lawan.
 */
async function handleGetCounters(request: Request, env: Env): Promise<Response> {
  const stored = await readDataset(env.MLBB_KV);
  if (!stored) {
    return jsonResponse(
      { error: 'dataset_unavailable', message: 'Belum ada snapshot di KV.' },
      503,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  const edges = counterEdgesOf(stored.payload);

  return jsonResponse(
    {
      available: true,
      count: edges.length,
      edges: edges.map((edge) => ({
        from: edge.from,
        to: edge.to,
        strength: edge.strength,
        advantage: edge.advantage_points,
        source: edge.source,
      })),
      generated_at_utc: stored.payload.manifest?.generated_at_utc ?? null,
    },
    200,
    request,
    env,
    {
      'Cache-Control': 'public, max-age=600, s-maxage=600, stale-while-revalidate=3600',
    }
  );
}

/**
 * Detail satu hero: skill, rating, base stats, matchup, dan item yang cocok.
 *
 *   GET /api/hero?id=alucard
 */
async function handleGetHeroDetail(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const id = url.searchParams.get('id');

  const stored = await readDataset(env.MLBB_KV);
  if (!stored) {
    return jsonResponse(
      { error: 'dataset_unavailable', message: 'Belum ada snapshot di KV.' },
      503,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  if (!id) {
    return jsonResponse(
      { error: 'missing_id', message: 'Parameter id wajib diisi.' },
      400,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  const hero = stored.payload.heroes.heroes.find((h) => h.id === id);
  if (!hero) {
    return jsonResponse(
      { error: 'hero_not_found', message: `Hero "${id}" tidak ada di dataset.` },
      404,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }

  const edges = stored.payload.counters.edges.filter((e) => e.from === id || e.to === id);
  const items = stored.payload.items.items.filter((item) => {
    const best = (item.best_for ?? '').toLowerCase();
    return best.includes(hero.name.toLowerCase()) || best.includes('all heroes');
  });

  return jsonResponse(
    {
      hero,
      counters: { edges },
      items: { items },
      runtime: { storedAt: stored.storedAt },
    },
    200,
    request,
    env,
    {
      'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600',
    }
  );
}

async function handleManualRefresh(request: Request, env: Env): Promise<Response> {
  const auth = authorizeRefresh(request, env);
  if (!auth.ok) {
    return jsonResponse(
      {
        error: auth.error,
        message: auth.message,
      },
      auth.status,
      request,
      env,
      auth.status === 503 ? { 'Cache-Control': 'no-store' } : undefined
    );
  }

  try {
    const meta = await refreshDataset(env, 'manual');
    return jsonResponse(
      {
        ok: true,
        meta,
      },
      200,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  } catch (error) {
    return jsonResponse(
      {
        error: 'refresh_failed',
        message: String(error),
      },
      500,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  }
}

async function handleScheduled(event: ScheduledEvent, env: Env): Promise<void> {
  try {
    await refreshDataset(env, `cron@${event.cron}`);
  } catch (error) {
    console.error('[scheduled] refresh failed', error);
  }
  try {
    await refreshPatchNotes(env);
  } catch (error) {
    console.error('[scheduled] patch notes refresh failed', error);
  }
  try {
    await refreshAdvanceServer(env);
  } catch (error) {
    console.error('[scheduled] advance server refresh failed', error);
  }
  try {
    await refreshSkins(env);
  } catch (error) {
    console.error('[scheduled] skins refresh failed', error);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return preflight(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/api/meta') {
      return handleGetMeta(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/api/dataset') {
      return handleGetDataset(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/api/heroes') {
      return handleGetHeroIndex(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/api/hero') {
      return handleGetHeroDetail(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/api/snapshots') {
      return handleGetSnapshots(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/api/deltas') {
      return handleGetDeltas(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/api/hero-trend') {
      return handleGetHeroTrend(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/api/counters') {
      return handleGetCounters(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/api/patch-notes') {
      return handleGetPatchNotes(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/api/advance-server') {
      return handleGetAdvanceServer(request, env);
    }

    if (request.method === 'POST' && url.pathname === '/api/advance-server/manual') {
      return handleManualAdvanceServer(request, env);
    }

    if (url.pathname === '/api/advance-server/manual') {
      return jsonResponse(
        {
          error: 'method_not_allowed',
          message:
            'Guna POST /api/advance-server/manual dengan Authorization: Bearer <REFRESH_API_TOKEN>.',
        },
        405,
        request,
        env,
        { Allow: 'POST', 'Cache-Control': 'no-store' }
      );
    }

    if (request.method === 'GET' && url.pathname === '/api/skins') {
      return handleGetSkins(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/api/skin-surveys') {
      return handleGetSkinSurveys(request, env);
    }

    if (request.method === 'POST' && url.pathname === '/api/skin-surveys/manual') {
      return handlePostSkinSurvey(request, env);
    }

    if (request.method === 'DELETE' && url.pathname === '/api/skin-surveys/manual') {
      return handleDeleteSkinSurvey(request, env);
    }

    if (url.pathname === '/api/skin-surveys/manual') {
      return jsonResponse(
        {
          error: 'method_not_allowed',
          message:
            'Guna POST atau DELETE /api/skin-surveys/manual dengan Authorization: Bearer <REFRESH_API_TOKEN>.',
        },
        405,
        request,
        env,
        { Allow: 'POST, DELETE', 'Cache-Control': 'no-store' }
      );
    }

    if (request.method === 'GET' && url.pathname === '/api/tournaments') {
      return handleGetTournaments(request, env);
    }

    if (request.method === 'POST' && url.pathname === '/api/refresh') {
      return handleManualRefresh(request, env);
    }

    // Refresh hanya POST. GET dulu dibenarkan dan hanya dibaca, tapi
    // ia sebenarnya menulis ke KV - jadi GET kini ditolak supaya tiada
    // prefetch / crawler / <img src> boleh memaksa refresh.
    if (url.pathname === '/api/refresh') {
      return jsonResponse(
        {
          error: 'method_not_allowed',
          message: 'Guna POST /api/refresh dengan Authorization: Bearer <REFRESH_API_TOKEN>.',
        },
        405,
        request,
        env,
        { Allow: 'POST', 'Cache-Control': 'no-store' }
      );
    }

    // Lagu hero: dihantar ke Worker dulu (run_worker_first) supaya boleh
    // pulangkan 206 + Content-Range - Safari/iOS perlukan Range untuk main
    // media. Tanpa Range, sesetengah peranti tidak boleh memain lagu.
    if (request.method === 'GET' && isAudioPath(url.pathname)) {
      const audio = await handleAudioAsset(request, env);
      if (audio) return audio;
    }

    return jsonResponse(
      {
        service: 'mlbb-meta-worker',
        endpoints: [
          '/api/meta',
          '/api/dataset',
          '/api/heroes',
          '/api/patch-notes',
          '/api/advance-server',
          '/api/advance-server/manual (POST, Bearer)',
          '/api/skins',
          '/api/skin-surveys',
          '/api/skin-surveys/manual (POST/DELETE, Bearer)',
          '/api/tournaments',
          '/api/hero',
          '/api/hero-trend',
          '/api/counters',
          '/api/snapshots',
          '/api/deltas',
          '/api/refresh (POST, Bearer)',
        ],
      },
      200,
      request,
      env,
      { 'Cache-Control': 'no-store' }
    );
  },

  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(handleScheduled(event, env));
  },
};
