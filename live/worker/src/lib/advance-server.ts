/**
 * MLBB Advance Server Patch Notes pipeline.
 *
 * Sumber automatik utama: MLBB Hub (`/patch-notes/sitemap.xml` ->
 * `/patch-notes/advanced/<version>`), dilaksanakan dalam `mlbbhub-advance.ts`.
 *
 * Sandaran boleh disahkan:
 *   1. Cache terakhir yang sah di Cloudflare KV (`advance_server_latest`)
 *   2. Input manual pentadbir melalui `POST /api/advance-server/manual`
 *   3. Artikel `/patch-notes/advanced/` daripada cache `mlbb:patch-notes:v3:latest`
 *
 * Disimpan secara berasingan dalam KV di bawah kunci `advance_server_latest`
 * supaya tidak bercampur dengan statistik Original Server.
 */
import { readPatchNotes } from './patch-notes';

export const ADVANCE_SERVER_KEY = 'advance_server_latest';
export const ADVANCE_SERVER_MAX_AGE_SECONDS = 60 * 60 * 4;
export const ADVANCE_MANUAL_MAX_AGE_SECONDS = 60 * 60 * 24;

export type AdvanceCategory = 'BUFF' | 'NERF' | 'ADJUST' | 'REVAMP' | 'NEW';
export type AdvanceEntryKind = 'hero' | 'item' | 'system';
export type AdvanceDataStatus = 'fresh' | 'cached' | 'manual' | 'stale' | 'unavailable';
export type AdvanceSourceType =
  | 'mlbbhub_advance'
  | 'manual_admin'
  | 'mlbb_official_fallback'
  | 'none';
export type AdvanceErrorCode = 'no_posts' | 'blocked_content' | 'upstream_error';

export interface AdvanceServerChange {
  name: string;
  slug: string;
  kind: AdvanceEntryKind;
  category: AdvanceCategory;
  summary: string;
  details: string[];
}

export interface AdvancePostMeta {
  title: string;
  version: string | null;
  date: string | null;
  url: string;
}

export interface AdvanceServerPayload {
  available: boolean;
  experimental: true;
  source: string;
  source_url: string;
  source_type: AdvanceSourceType;
  data_status: AdvanceDataStatus;
  is_stale?: boolean;
  fetched_at: string;
  patch_version: string | null;
  date: string | null;
  title: string | null;
  post_url: string | null;
  is_manual: boolean;
  count: number;
  changes: AdvanceServerChange[];
  recent_posts: AdvancePostMeta[];
  raw_excerpt?: string;
  last_error_code?: AdvanceErrorCode | null;
  reason?: string;
  message?: string;
}

const VERSION_RE = /\b(\d+\.\d+\.\d+(?:\.\d+)?[a-z]?)\b/i;

/**
 * Kesan halaman sekatan rangkaian / cabaran anti-bot supaya ia tidak pernah
 * dihuraikan atau disimpan sebagai nota patch Advance Server.
 */
export function isBlockedPayloadText(text: string): boolean {
  const lower = (text || '').toLowerCase();
  return (
    lower.includes('blocked by network security') ||
    lower.includes('you have been blocked') ||
    lower.includes('just a moment...') ||
    lower.includes('cf-chl-opt') ||
    lower.includes('challenge-platform/h/g') ||
    lower.includes('enable javascript and cookies to continue') ||
    (lower.includes('<!doctype html') && lower.includes('access denied')) ||
    (lower.includes('<html') && lower.includes('access denied') && lower.length < 15_000)
  );
}

function slugifyName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function decodeEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripMarkdown(line: string): string {
  return decodeEntities(line)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Kesan kategori perubahan daripada penanda eksplisit atau kata kunci. */
export function detectAdvanceCategory(text: string): AdvanceCategory {
  const raw = text || '';
  if (/\bNEW\s+(?:HERO|ITEM|EQUIPMENT)\b|\[\s*NEW\s*\]|\(\s*NEW\s*\)/i.test(raw)) return 'NEW';
  if (/\bREVAMP(?:ED)?\b|\bREWORK(?:ED)?\b|\[\s*REVAMP\s*\]|\(\s*REVAMP\s*\)/i.test(raw)) {
    return 'REVAMP';
  }
  if (/\(\s*[↑▲]\s*\)|\[\s*BUFF\s*\]|\(\s*BUFF(?:ED)?\s*\)|\bBUFF(?:ED)?\b/i.test(raw)) {
    return 'BUFF';
  }
  if (/\(\s*[↓▼]\s*\)|\[\s*NERF\s*\]|\(\s*NERF(?:ED)?\s*\)|\bNERF(?:ED)?\b/i.test(raw)) {
    return 'NERF';
  }
  if (/\(\s*[~≈]\s*\)|\[\s*ADJUST\s*\]|\(\s*ADJUST(?:ED)?\s*\)/i.test(raw)) {
    return 'ADJUST';
  }

  const upHits = (
    raw.match(/\b(increased?|improved?|raised?|enhanced?|higher|boosted?|now restores?)\b/gi) ??
    []
  ).length;
  const downHits = (
    raw.match(/\b(decreased?|reduced?|lowered?|removed?|shortened?|nerfed?|weakened?)\b/gi) ?? []
  ).length;
  if (upHits > 0 && downHits === 0) return 'BUFF';
  if (downHits > 0 && upHits === 0) return 'NERF';
  return 'ADJUST';
}

function cleanEntryName(raw: string): string {
  return stripMarkdown(raw)
    .replace(/^#{1,6}\s*/, '')
    .replace(/^[-*•]+\s*/, '')
    .replace(/^\d+[.)]\s*/, '')
    .replace(
      /\s*[\[(](?:↑|↓|~|▲|▼|≈|buff(?:ed)?|nerf(?:ed)?|adjust(?:ed)?|revamp(?:ed)?|rework(?:ed)?|new)[\])]\s*/gi,
      ' '
    )
    .replace(/^(?:new\s+hero|new\s+item|hero|item)\s*[:—-]\s*/i, '')
    .replace(/[:—-]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isIgnoredHeading(line: string): boolean {
  return /^(?:from\s+the\s+designers|designer(?:'s)?\s+notes?|mobile\s+legends|patch\s+notes|overview|summary|note|notes|source|credits|feedback|survey|table\s+of\s+contents|events?|skins?|free\s+heroes|bug\s+fixes|system\s+adjustments?|other|ui|shop|battlefield\s+effects?|lord|turtle|minions?|turrets?|creeps?)\b/i.test(
    line
  );
}

function looksLikeSectionSwitch(line: string): AdvanceEntryKind | 'ignore' | null {
  const clean = stripMarkdown(line).replace(/^#{1,6}\s*/, '').trim();
  if (/^(?:[IVX]+\.\s*)?(?:new\s+)?hero(?:\s+adjustments?|\s+changes?|\s+revamps?)?$/i.test(clean)) {
    return 'hero';
  }
  if (
    /^(?:[IVX]+\.\s*)?(?:equipment|item|battlefield\s+equipment|emblem)(?:\s+adjustments?|\s+changes?)?$/i.test(
      clean
    )
  ) {
    return 'item';
  }
  if (
    /^(?:[IVX]+\.\s*)?(?:battlefield|system|gameplay|map|ranking|matchmaking)(?:\s+adjustments?|\s+changes?)?$/i.test(
      clean
    )
  ) {
    return 'system';
  }
  if (
    /^(?:[IVX]+\.\s*)?(?:events?|new\s+events?|free\s+heroes|skins?|bug\s+fixes|other\s+adjustments?|arcade|magic\s+chess)/i.test(
      clean
    )
  ) {
    return 'ignore';
  }
  return null;
}

function looksLikeEntryHeader(rawLine: string, cleanLine: string): boolean {
  if (!cleanLine || cleanLine.length < 2 || cleanLine.length > 72) return false;
  if (isIgnoredHeading(cleanLine)) return false;

  if (
    /[\[(]\s*(?:↑|↓|~|▲|▼|≈|buff(?:ed)?|nerf(?:ed)?|adjust(?:ed)?|revamp(?:ed)?|rework(?:ed)?|new)\s*[\])]/i.test(
      rawLine
    )
  ) {
    return true;
  }

  if (/^#{2,5}\s+/.test(rawLine.trim())) return true;
  if (/^\*\*[^*]{2,42}\*\*(?:\s*[:—-].{0,24})?$/.test(rawLine.trim())) return true;
  if (/^[A-Z][A-Za-z0-9'’.\- ]{1,30}(?:\s*:\s*$)/.test(cleanLine)) return true;

  return false;
}

function extractDate(text: string, fallbackIso?: string | null): string | null {
  const m1 = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (m1?.[1]) return m1[1];
  const m2 = text.match(
    /\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+20\d{2})\b/i
  );
  if (m2?.[1]) {
    const parsed = new Date(`${m2[1]} UTC`);
    if (Number.isFinite(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  if (fallbackIso) {
    const parsed = new Date(fallbackIso);
    if (Number.isFinite(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  return null;
}

export interface ParseAdvanceOptions {
  title?: string | null;
  version?: string | null;
  date?: string | null;
  postUrl?: string | null;
  source?: string;
  sourceUrl?: string;
  sourceType?: AdvanceSourceType;
  dataStatus?: AdvanceDataStatus;
  isManual?: boolean;
  recentPosts?: AdvancePostMeta[];
  createdUtcSeconds?: number | null;
}

/**
 * Penghurai teks nota patch Advance Server kepada JSON berstruktur.
 * Menolak teks HTML / halaman sekatan rangkaian supaya tidak pernah dipaparkan
 * sebagai nota patch.
 */
export function parseAdvancePatchNotes(
  rawText: string,
  options: ParseAdvanceOptions = {}
): AdvanceServerPayload {
  const text = (rawText || '').replace(/\r\n/g, '\n').trim();
  const title = options.title?.trim() || null;
  const sourceType: AdvanceSourceType =
    options.sourceType ?? (options.isManual ? 'manual_admin' : 'mlbbhub_advance');
  const dataStatus: AdvanceDataStatus =
    options.dataStatus ?? (options.isManual ? 'manual' : 'fresh');

  if (isBlockedPayloadText(text) || (title && isBlockedPayloadText(title))) {
    return {
      available: false,
      experimental: true,
      source: options.source ?? 'MLBB Hub (mlbbhub.com)',
      source_url: options.sourceUrl ?? options.postUrl ?? 'https://mlbbhub.com/patch-notes/',
      source_type: sourceType,
      data_status: 'unavailable',
      fetched_at: new Date().toISOString(),
      patch_version: null,
      date: null,
      title: null,
      post_url: null,
      is_manual: Boolean(options.isManual),
      count: 0,
      changes: [],
      recent_posts: options.recentPosts ?? [],
      last_error_code: 'blocked_content',
      reason: 'blocked_content',
      message: 'Kandungan sumber kelihatan seperti halaman sekatan rangkaian dan tidak dipaparkan.',
    };
  }

  const fallbackIso =
    options.createdUtcSeconds && Number.isFinite(options.createdUtcSeconds)
      ? new Date(options.createdUtcSeconds * 1000).toISOString()
      : null;

  const patchVersion =
    options.version?.trim() ||
    (title ? VERSION_RE.exec(title)?.[1] : null) ||
    VERSION_RE.exec(text.slice(0, 400))?.[1] ||
    null;

  const date =
    options.date?.trim() || extractDate(`${title ?? ''}\n${text.slice(0, 600)}`, fallbackIso);

  const lines = text.split('\n');
  const changes: AdvanceServerChange[] = [];
  let section: AdvanceEntryKind | 'ignore' = 'hero';
  let current: {
    rawHeader: string;
    name: string;
    kind: AdvanceEntryKind;
    lines: string[];
  } | null = null;

  const flush = () => {
    if (!current) return;
    const cleanName = current.name;
    const bodyText = current.lines.join(' ');
    const combined = `${current.rawHeader} ${bodyText}`.trim();
    if (
      cleanName &&
      cleanName.length >= 2 &&
      (current.lines.length > 0 || /[\[(]/.test(current.rawHeader))
    ) {
      const category = detectAdvanceCategory(combined);
      const summary = current.lines[0] ? current.lines[0].slice(0, 220) : `${category} adjustment`;
      const slug = slugifyName(cleanName);
      if (slug) {
        changes.push({
          name: cleanName,
          slug,
          kind: current.kind,
          category,
          summary,
          details: current.lines.slice(0, 14),
        });
      }
    }
    current = null;
  };

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (/^[-_*]{3,}$/.test(trimmed)) continue;

    const clean = stripMarkdown(trimmed);
    if (!clean) continue;

    const switchTo = looksLikeSectionSwitch(trimmed);
    if (switchTo !== null) {
      flush();
      section = switchTo;
      continue;
    }

    if (section === 'ignore') continue;

    if (looksLikeEntryHeader(trimmed, clean)) {
      const candidateName = cleanEntryName(trimmed);
      const isSkillSubline =
        Boolean(current) &&
        /^(?:passive|skill\s*\d|s\d|ultimate|ult|1st|2nd|3rd|4th|attribute|base\s+stat|basic\s+attack|unique\s+passive|unique\s+active)\b/i.test(
          candidateName
        );
      if (!isSkillSubline && candidateName.length >= 2 && candidateName.length <= 36) {
        flush();
        current = {
          rawHeader: trimmed,
          name: candidateName,
          kind: section,
          lines: [],
        };
        const inlineMatch = clean.match(/[:—]\s+(.{8,})$/);
        if (inlineMatch?.[1]) {
          current.lines.push(inlineMatch[1].trim());
        }
        continue;
      }
    }

    if (current) {
      const lineText = clean.replace(/^[-*•]\s*/, '').trim();
      if (lineText && !/^https?:\/\/\S+$/i.test(lineText)) {
        current.lines.push(lineText);
      }
    }
  }
  flush();

  const byKey = new Map<string, AdvanceServerChange>();
  for (const change of changes) {
    const key = `${change.kind}:${change.slug}`;
    const prev = byKey.get(key);
    if (!prev || change.details.length > prev.details.length) {
      byKey.set(key, change);
    }
  }
  const uniqueChanges = [...byKey.values()];

  return {
    available: uniqueChanges.length > 0 || text.length > 20,
    experimental: true,
    source:
      options.source ?? (options.isManual ? 'Manual Input (Admin)' : 'MLBB Hub (mlbbhub.com)'),
    source_url: options.sourceUrl ?? options.postUrl ?? 'https://mlbbhub.com/patch-notes/',
    source_type: sourceType,
    data_status: dataStatus,
    is_stale: false,
    fetched_at: new Date().toISOString(),
    patch_version: patchVersion,
    date,
    title,
    post_url: options.postUrl ?? null,
    is_manual: Boolean(options.isManual),
    count: uniqueChanges.length,
    changes: uniqueChanges,
    recent_posts: options.recentPosts ?? [],
    raw_excerpt: stripMarkdown(text).slice(0, 600),
    last_error_code: null,
  };
}

/**
 * Sandaran sekunder: semak sama ada cache `mlbb:patch-notes:v3:latest`
 * mengandungi artikel `/patch-notes/advanced/` daripada MLBB Hub (tiada permintaan
 * rangkaian tambahan).
 */
export async function readOfficialAdvanceFallback(
  kv?: KVNamespace
): Promise<AdvanceServerPayload | null> {
  const notes = await readPatchNotes(kv);
  if (!notes?.available || !notes.articles?.length) return null;

  const advanceArticle = notes.articles.find(
    (article) =>
      /\/patch-notes\/advanced?\//i.test(article.url) || /adv(?:ance)?\.?\s*server/i.test(article.title)
  );
  if (!advanceArticle) return null;

  const body = (advanceArticle.blocks ?? [])
    .map((block) => (block.kind === 'h' ? `### ${block.text}` : block.text))
    .join('\n');
  if (!body.trim()) return null;

  const parsed = parseAdvancePatchNotes(body, {
    title: advanceArticle.title,
    version: advanceArticle.version,
    date: advanceArticle.published_at ? advanceArticle.published_at.slice(0, 10) : null,
    postUrl: advanceArticle.url,
    source: 'MLBB Hub (Advance Server Fallback)',
    sourceUrl: advanceArticle.url,
    sourceType: 'mlbb_official_fallback',
    dataStatus: 'cached',
    isManual: false,
  });
  return parsed.available ? parsed : null;
}

/**
 * Himpunkan respons akhir dengan mengekalkan status cache yang jujur.
 */
export function markPayloadStatus(
  payload: AdvanceServerPayload,
  status: AdvanceDataStatus,
  overrides: Partial<AdvanceServerPayload> = {}
): AdvanceServerPayload {
  return {
    ...payload,
    data_status: status,
    is_stale: status === 'stale',
    ...overrides,
  };
}

export async function readAdvanceServer(
  kv?: KVNamespace
): Promise<AdvanceServerPayload | null> {
  if (!kv) return null;
  const cached = (await kv.get<AdvanceServerPayload>(ADVANCE_SERVER_KEY, 'json')) ?? null;
  if (!cached || !cached.available) return null;
  // Jangan pulangkan cache lama yang mengandungi halaman sekatan
  if (cached.raw_excerpt && isBlockedPayloadText(cached.raw_excerpt)) return null;
  return cached;
}

export async function writeAdvanceServer(
  kv: KVNamespace | undefined,
  payload: AdvanceServerPayload
): Promise<void> {
  if (!kv || !payload.available) return;
  await kv.put(ADVANCE_SERVER_KEY, JSON.stringify(payload), {
    expirationTtl: 60 * 60 * 24 * 14,
  });
}

export function isAdvanceServerStale(payload: AdvanceServerPayload | null): boolean {
  if (!payload || !payload.fetched_at) return true;
  const maxAgeMs = payload.is_manual
    ? ADVANCE_MANUAL_MAX_AGE_SECONDS * 1000
    : ADVANCE_SERVER_MAX_AGE_SECONDS * 1000;
  const age = Date.now() - new Date(payload.fetched_at).getTime();
  return !Number.isFinite(age) || age > maxAgeMs;
}
