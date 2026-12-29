/**
 * Kalendar Skin & Acara (MLBBDex Public API v1) + Tracker Survey Skin Manual.
 *
 * - Kalendar skin & acara disimpan dalam KV di bawah `mlbb:skins:v1:latest`
 *   (sumber: Mobile Legends Wiki CC BY-SA melalui MLBBDex Public API v1).
 * - Survey skin (konsep/undian dalam game yang tiada API rasmi Moonton)
 *   disimpan secara berasingan dalam `mlbb:skin-surveys:v1:latest` dan diurus
 *   oleh pentadbir melalui `POST / DELETE /api/skin-surveys/manual`.
 */

export const SKINS_KEY = 'mlbb:skins:v1:latest';
export const SKINS_MAX_AGE_SECONDS = 60 * 60 * 6;
export const SKIN_SURVEYS_KEY = 'mlbb:skin-surveys:v1:latest';
const MAX_SURVEYS = 40;
const FETCH_TIMEOUT_MS = 10_000;

export const MLBBDEX_SKINS_URL = 'https://mlbbdex.com/api/v1/skins?limit=40';
export const MLBBDEX_EVENTS_URL = 'https://mlbbdex.com/api/v1/events';

export type SkinsDataStatus = 'fresh' | 'cached' | 'stale' | 'unavailable';

export interface SkinRelease {
  id: string;
  hero: string;
  name: string;
  release: string | null;
  rarity: string | null;
  series: string | null;
  image: string | null;
}

export interface SkinEvent {
  name: string;
  kind: string;
  hero: string | null;
  skin: string | null;
  start: string | null;
  end: string | null;
  image: string | null;
  link: string | null;
}

export interface SkinsPayload {
  available: boolean;
  source: string;
  source_url: string;
  license: string;
  data_status: SkinsDataStatus;
  is_stale?: boolean;
  fetched_at: string;
  skin_count: number;
  event_count: number;
  skins: SkinRelease[];
  events: SkinEvent[];
  message?: string;
}

export type SkinSurveyStatus = 'active' | 'ended' | 'planned';

export interface SkinSurveyEntry {
  id: string;
  hero: string;
  hero_slug: string;
  title: string;
  tier: string;
  themes: string[];
  status: SkinSurveyStatus;
  survey_date: string;
  source_label: string;
  source_url: string | null;
  image_url: string | null;
  notes: string;
  submitted_at: string;
}

export interface SkinSurveysPayload {
  available: boolean;
  count: number;
  updated_at: string | null;
  surveys: SkinSurveyEntry[];
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function safeMlbbDexImage(raw: unknown): string | null {
  const url = sanitizeHttpUrl(raw);
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname === 'mlbbdex.com' || parsed.hostname.endsWith('.mlbbdex.com')) {
      return url;
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'MLBB-Almanac-Worker/1.0 (+https://mlbb-almanac.pages.dev)',
      },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

interface RawSkinRow {
  id?: unknown;
  hero?: unknown;
  name?: unknown;
  release?: unknown;
  rarity?: unknown;
  series?: unknown;
  image?: unknown;
}

interface RawEventRow {
  name?: unknown;
  kind?: unknown;
  hero?: unknown;
  skin?: unknown;
  start?: unknown;
  end?: unknown;
  image?: unknown;
  link?: unknown;
}

interface RawApiList<T> {
  data?: T[];
  source?: { name?: string; url?: string; license?: string };
}

export function normalizeSkinsResponse(
  skinsRaw: RawApiList<RawSkinRow> | null,
  eventsRaw: RawApiList<RawEventRow> | null
): SkinsPayload {
  const skins: SkinRelease[] = [];
  for (const row of skinsRaw?.data ?? []) {
    const hero = typeof row.hero === 'string' ? row.hero.trim() : '';
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    if (!hero || !name) continue;
    const id = typeof row.id === 'string' || typeof row.id === 'number'
      ? String(row.id)
      : `${slugify(hero)}-${slugify(name)}`;
    skins.push({
      id,
      hero,
      name,
      release: typeof row.release === 'string' ? row.release.trim() || null : null,
      rarity: typeof row.rarity === 'string' ? row.rarity.trim() || null : null,
      series: typeof row.series === 'string' ? row.series.trim() || null : null,
      image: safeMlbbDexImage(row.image),
    });
  }

  const events: SkinEvent[] = [];
  for (const row of eventsRaw?.data ?? []) {
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    if (!name) continue;
    events.push({
      name,
      kind: typeof row.kind === 'string' ? row.kind.trim() || 'event' : 'event',
      hero: typeof row.hero === 'string' ? row.hero.trim() || null : null,
      skin: typeof row.skin === 'string' ? row.skin.trim() || null : null,
      start: typeof row.start === 'string' ? row.start.trim() || null : null,
      end: typeof row.end === 'string' ? row.end.trim() || null : null,
      image: safeMlbbDexImage(row.image),
      link: sanitizeHttpUrl(row.link),
    });
  }

  const available = skins.length > 0 || events.length > 0;
  return {
    available,
    source: 'MLBBDex API v1 (Mobile Legends Wiki)',
    source_url: 'https://mlbbdex.com/api/v1/skins',
    license: skinsRaw?.source?.license ?? eventsRaw?.source?.license ?? 'CC BY-SA',
    data_status: available ? 'fresh' : 'unavailable',
    is_stale: false,
    fetched_at: new Date().toISOString(),
    skin_count: skins.length,
    event_count: events.length,
    skins,
    events,
    ...(available ? {} : { message: 'Tiada data skin atau acara diterima daripada MLBBDex buat masa ini.' }),
  };
}

export async function fetchSkinsAndEvents(options: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
} = {}): Promise<SkinsPayload> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;

  const [skinsRes, eventsRes] = await Promise.allSettled([
    fetchJsonWithTimeout<RawApiList<RawSkinRow>>(MLBBDEX_SKINS_URL, fetchImpl, timeoutMs),
    fetchJsonWithTimeout<RawApiList<RawEventRow>>(MLBBDEX_EVENTS_URL, fetchImpl, timeoutMs),
  ]);

  const skinsData = skinsRes.status === 'fulfilled' ? skinsRes.value : null;
  const eventsData = eventsRes.status === 'fulfilled' ? eventsRes.value : null;

  const payload = normalizeSkinsResponse(skinsData, eventsData);
  if (!payload.available) {
    const errParts: string[] = [];
    if (skinsRes.status === 'rejected') errParts.push(`skins: ${String(skinsRes.reason).slice(0, 60)}`);
    if (eventsRes.status === 'rejected') errParts.push(`events: ${String(eventsRes.reason).slice(0, 60)}`);
    if (errParts.length) {
      payload.message = `Sumber kalendar skin tidak tersedia (${errParts.join('; ')}).`;
    }
  }
  return payload;
}

export async function readSkinsCache(kv?: KVNamespace): Promise<SkinsPayload | null> {
  if (!kv) return null;
  const cached = (await kv.get<SkinsPayload>(SKINS_KEY, 'json')) ?? null;
  return cached && cached.available ? cached : null;
}

export async function writeSkinsCache(kv: KVNamespace | undefined, payload: SkinsPayload): Promise<void> {
  if (!kv || !payload.available) return;
  await kv.put(SKINS_KEY, JSON.stringify(payload), { expirationTtl: 60 * 60 * 24 * 7 });
}

export function isSkinsCacheStale(payload: SkinsPayload | null): boolean {
  if (!payload?.fetched_at) return true;
  const age = Date.now() - new Date(payload.fetched_at).getTime();
  return !Number.isFinite(age) || age > SKINS_MAX_AGE_SECONDS * 1000;
}

/* ==================== Manual Skin Survey Tracker ==================== */

export interface SkinSurveyInput {
  hero?: unknown;
  title?: unknown;
  tier?: unknown;
  themes?: unknown;
  status?: unknown;
  survey_date?: unknown;
  source_label?: unknown;
  source_url?: unknown;
  image_url?: unknown;
  notes?: unknown;
}

export function validateSkinSurveyInput(
  input: SkinSurveyInput
): { ok: true; entry: SkinSurveyEntry } | { ok: false; message: string } {
  const hero = typeof input.hero === 'string' ? input.hero.trim().slice(0, 60) : '';
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 120) : '';
  if (!hero || hero.length < 2) {
    return { ok: false, message: 'Nama hero wajib diisi (sekurang-kurangnya 2 aksara).' };
  }
  if (!title || title.length < 3) {
    return { ok: false, message: 'Tajuk survey skin wajib diisi (sekurang-kurangnya 3 aksara).' };
  }

  const tier = typeof input.tier === 'string' ? input.tier.trim().slice(0, 40) || 'Epic' : 'Epic';
  const rawThemes = Array.isArray(input.themes)
    ? input.themes
    : typeof input.themes === 'string'
      ? input.themes.split(/[,\n]/)
      : [];
  const themes = rawThemes
    .map((item) => String(item ?? '').trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 8);

  const rawStatus = typeof input.status === 'string' ? input.status.trim().toLowerCase() : 'active';
  const status: SkinSurveyStatus =
    rawStatus === 'ended' || rawStatus === 'planned' ? rawStatus : 'active';

  const nowIso = new Date().toISOString();
  const rawDate = typeof input.survey_date === 'string' ? input.survey_date.trim() : '';
  const surveyDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : nowIso.slice(0, 10);

  const sourceLabel =
    typeof input.source_label === 'string' && input.source_label.trim()
      ? input.source_label.trim().slice(0, 80)
      : 'In-game Survey (Manual Admin)';

  const sourceUrl = sanitizeHttpUrl(input.source_url);
  if (typeof input.source_url === 'string' && input.source_url.trim() && !sourceUrl) {
    return { ok: false, message: 'source_url mesti bermula dengan https:// atau http://.' };
  }

  const imageUrl = sanitizeHttpUrl(input.image_url);
  if (typeof input.image_url === 'string' && input.image_url.trim() && !imageUrl) {
    return { ok: false, message: 'image_url mesti bermula dengan https:// atau http://.' };
  }

  const notes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 600) : '';
  const heroSlug = slugify(hero);
  const rand = Math.random().toString(36).slice(2, 7);
  const id = `${heroSlug || 'skin'}-${surveyDate.replace(/-/g, '')}-${rand}`;

  return {
    ok: true,
    entry: {
      id,
      hero,
      hero_slug: heroSlug,
      title,
      tier,
      themes,
      status,
      survey_date: surveyDate,
      source_label: sourceLabel,
      source_url: sourceUrl,
      image_url: imageUrl,
      notes,
      submitted_at: nowIso,
    },
  };
}

export async function readSkinSurveys(kv?: KVNamespace): Promise<SkinSurveysPayload> {
  if (!kv) {
    return { available: true, count: 0, updated_at: null, surveys: [] };
  }
  const stored = (await kv.get<SkinSurveysPayload>(SKIN_SURVEYS_KEY, 'json')) ?? null;
  if (!stored || !Array.isArray(stored.surveys)) {
    return { available: true, count: 0, updated_at: null, surveys: [] };
  }
  return {
    available: true,
    count: stored.surveys.length,
    updated_at: stored.updated_at ?? null,
    surveys: stored.surveys,
  };
}

export async function addSkinSurvey(
  kv: KVNamespace | undefined,
  entry: SkinSurveyEntry
): Promise<SkinSurveysPayload> {
  const current = await readSkinSurveys(kv);
  const nextList = [entry, ...current.surveys.filter((s) => s.id !== entry.id)].slice(0, MAX_SURVEYS);
  const nextPayload: SkinSurveysPayload = {
    available: true,
    count: nextList.length,
    updated_at: new Date().toISOString(),
    surveys: nextList,
  };
  if (kv) {
    await kv.put(SKIN_SURVEYS_KEY, JSON.stringify(nextPayload), {
      expirationTtl: 60 * 60 * 24 * 90,
    });
  }
  return nextPayload;
}

export async function deleteSkinSurvey(
  kv: KVNamespace | undefined,
  id: string
): Promise<{ deleted: boolean; payload: SkinSurveysPayload }> {
  const current = await readSkinSurveys(kv);
  const nextList = current.surveys.filter((s) => s.id !== id);
  const deleted = nextList.length !== current.surveys.length;
  const nextPayload: SkinSurveysPayload = {
    available: true,
    count: nextList.length,
    updated_at: deleted ? new Date().toISOString() : current.updated_at,
    surveys: nextList,
  };
  if (kv && deleted) {
    await kv.put(SKIN_SURVEYS_KEY, JSON.stringify(nextPayload), {
      expirationTtl: 60 * 60 * 24 * 90,
    });
  }
  return { deleted, payload: nextPayload };
}
