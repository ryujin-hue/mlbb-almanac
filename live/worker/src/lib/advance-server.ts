/**
 * MLBB Advance Server Patch Notes pipeline.
 *
 * Sumber automatik: suapan JSON awam Reddit r/MobileLegendsGame.
 *   https://www.reddit.com/r/MobileLegendsGame/search.json?q=Patch+Notes+Adv.+Server&restrict_sr=on&sort=new&limit=5
 *
 * Disimpan secara berasingan dalam KV di bawah kunci `advance_server_latest`
 * supaya tidak bercampur dengan statistik Original Server.
 *
 * Turut menyediakan parser tulen `parseAdvancePatchNotes` yang digunakan oleh
 * endpoint sandaran manual `POST /api/advance-server/manual`.
 */

export const ADVANCE_SERVER_KEY = 'advance_server_latest';
export const ADVANCE_SERVER_MAX_AGE_SECONDS = 60 * 60 * 4;
export const REDDIT_ADVANCE_URL =
  'https://www.reddit.com/r/MobileLegendsGame/search.json?q=Patch+Notes+Adv.+Server&restrict_sr=on&sort=new&limit=5';

/** User-Agent tersuai yang sah mengikut garis panduan API Reddit. */
export const REDDIT_USER_AGENT =
  'web:mlbb-almanac:v2.0 (by /u/mlbb-almanac-bot; +https://mlbb-almanac.pages.dev)';

export type AdvanceCategory = 'BUFF' | 'NERF' | 'ADJUST' | 'REVAMP' | 'NEW';
export type AdvanceEntryKind = 'hero' | 'item' | 'system';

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
  reason?: string;
  message?: string;
}

const VERSION_RE = /\b(\d+\.\d+\.\d+(?:\.\d+)?[a-z]?)\b/i;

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

  // Inferensi lembut berdasarkan kata kerja utama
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
    .replace(/\s*[\[(](?:↑|↓|~|▲|▼|≈|buff(?:ed)?|nerf(?:ed)?|adjust(?:ed)?|revamp(?:ed)?|rework(?:ed)?|new)[\])]\s*/gi, ' ')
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

  // Penanda eksplisit seperti "(↑)", "(↓)", "(~)", "[BUFF]", "[NERF]", "[REVAMP]", "[NEW]"
  if (
    /[\[(]\s*(?:↑|↓|~|▲|▼|≈|buff(?:ed)?|nerf(?:ed)?|adjust(?:ed)?|revamp(?:ed)?|rework(?:ed)?|new)\s*[\])]/i.test(
      rawLine
    )
  ) {
    return true;
  }

  // Heading markdown: "### Alucard" atau "## **Fanny**"
  if (/^#{2,5}\s+/.test(rawLine.trim())) return true;

  // Bold header berdiri sendiri: "**Lancelot**" atau "**Blade of Despair** — Adjusted"
  if (/^\*\*[^*]{2,42}\*\*(?:\s*[:—-].{0,24})?$/.test(rawLine.trim())) return true;

  // Header pendek bergaya "Alucard:" atau "Hero Name (Revamped)"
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
  isManual?: boolean;
  recentPosts?: AdvancePostMeta[];
  createdUtcSeconds?: number | null;
}

/**
 * Penghurai teks nota patch Advance Server kepada JSON berstruktur.
 * Selamat terhadap variasi markdown Reddit dan tampalan teks mentah dari dalam permainan.
 */
export function parseAdvancePatchNotes(
  rawText: string,
  options: ParseAdvanceOptions = {}
): AdvanceServerPayload {
  const text = (rawText || '').replace(/\r\n/g, '\n').trim();
  const title = options.title?.trim() || null;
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
    if (cleanName && cleanName.length >= 2 && (current.lines.length > 0 || /[\[(]/.test(current.rawHeader))) {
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
      // Jangan treat baris skill panjang seperti "Passive — Deals 120%..." sebagai nama hero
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
        // Jika baris header turut ada nota selepas ':' atau '—' di hujung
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

  // Deduplikasi mengikut (kind, slug) sambil kekalkan entri yang lebih terperinci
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
    source: options.source ?? (options.isManual ? 'Manual Input (Admin)' : 'Reddit r/MobileLegendsGame'),
    source_url: options.sourceUrl ?? options.postUrl ?? REDDIT_ADVANCE_URL,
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
  };
}

interface RedditListingChild {
  data?: {
    title?: string;
    selftext?: string;
    permalink?: string;
    url?: string;
    created_utc?: number;
  };
}

interface RedditListing {
  data?: {
    children?: RedditListingChild[];
  };
}

/** Tarik nota patch Advance Server terkini daripada suapan JSON Reddit. */
export async function fetchAdvanceServerNotes(timeoutMs = 10000): Promise<AdvanceServerPayload> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(REDDIT_ADVANCE_URL, {
      method: 'GET',
      headers: {
        'User-Agent': REDDIT_USER_AGENT,
        Accept: 'application/json',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Reddit HTTP ${response.status}`);
    }

    const listing = (await response.json()) as RedditListing;
    const children = listing.data?.children ?? [];
    const posts = children
      .map((child) => child.data)
      .filter((data): data is NonNullable<typeof data> => Boolean(data?.title));

    const recentPosts: AdvancePostMeta[] = posts.map((post) => ({
      title: post.title ?? '',
      version: VERSION_RE.exec(post.title ?? '')?.[1] ?? null,
      date:
        post.created_utc && Number.isFinite(post.created_utc)
          ? new Date(post.created_utc * 1000).toISOString().slice(0, 10)
          : null,
      url: post.permalink ? `https://www.reddit.com${post.permalink}` : post.url ?? REDDIT_ADVANCE_URL,
    }));

    // Utamakan pos yang mempunyai teks selftext nota patch
    const chosen = posts.find((post) => (post.selftext ?? '').trim().length > 80) ?? posts[0];
    if (!chosen) {
      return {
        available: false,
        experimental: true,
        source: 'Reddit r/MobileLegendsGame',
        source_url: REDDIT_ADVANCE_URL,
        fetched_at: new Date().toISOString(),
        patch_version: null,
        date: null,
        title: null,
        post_url: null,
        is_manual: false,
        count: 0,
        changes: [],
        recent_posts: recentPosts,
        reason: 'no_posts',
        message: 'Tiada nota patch Advance Server ditemui dalam carian Reddit terkini.',
      };
    }

    const postUrl = chosen.permalink
      ? `https://www.reddit.com${chosen.permalink}`
      : chosen.url ?? REDDIT_ADVANCE_URL;

    return parseAdvancePatchNotes(chosen.selftext ?? '', {
      title: chosen.title ?? null,
      postUrl,
      source: 'Reddit r/MobileLegendsGame',
      sourceUrl: postUrl,
      isManual: false,
      recentPosts,
      createdUtcSeconds: chosen.created_utc ?? null,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function readAdvanceServer(
  kv?: KVNamespace
): Promise<AdvanceServerPayload | null> {
  if (!kv) return null;
  return (await kv.get<AdvanceServerPayload>(ADVANCE_SERVER_KEY, 'json')) ?? null;
}

export async function writeAdvanceServer(
  kv: KVNamespace | undefined,
  payload: AdvanceServerPayload
): Promise<void> {
  if (!kv) return;
  await kv.put(ADVANCE_SERVER_KEY, JSON.stringify(payload), {
    expirationTtl: 60 * 60 * 24 * 14,
  });
}

export function isAdvanceServerStale(payload: AdvanceServerPayload | null): boolean {
  if (!payload || !payload.fetched_at) return true;
  // Data manual disimpan segar selama 24 jam supaya tidak ditimpa serta-merta oleh pos Reddit lama
  const maxAgeMs = payload.is_manual
    ? 24 * 60 * 60 * 1000
    : ADVANCE_SERVER_MAX_AGE_SECONDS * 1000;
  const age = Date.now() - new Date(payload.fetched_at).getTime();
  return !Number.isFinite(age) || age > maxAgeMs;
}
