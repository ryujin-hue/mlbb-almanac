/**
 * Pengambil & penghurai nota patch Advance Server daripada MLBB Hub.
 *
 * Sumber: https://mlbbhub.com/patch-notes/sitemap.xml & halaman publik
 * `/patch-notes/advanced/<version>`. `robots.txt` MLBB Hub membenarkan `/`
 * dan hanya melarang `/api/` — modul ini TIDAK pernah memanggil `/api/`.
 *
 * Semua kandungan kekal milik MLBB Hub; Almanac memaparkan kredit serta
 * pautan terus ke sumber asal.
 */
import {
  isBlockedPayloadText,
  type AdvanceCategory,
  type AdvancePostMeta,
  type AdvanceServerChange,
  type AdvanceServerPayload,
} from './advance-server';

export const MLBBHUB_SITEMAP_URL = 'https://mlbbhub.com/patch-notes/sitemap.xml';
export const MLBBHUB_SOURCE_LABEL = 'MLBB Hub (mlbbhub.com)';
const MLBBHUB_UA = 'MLBB-Almanac-Worker/1.0 (+https://mlbb-almanac.pages.dev)';
const FETCH_TIMEOUT_MS = 10_000;
const VERSION_RE = /\b(\d+\.\d+\.\d+(?:\.\d+)?[a-z]?)\b/i;

export interface SitemapEntry {
  url: string;
  version: string;
  lastmod: string | null;
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 1_114_112 ? String.fromCodePoint(n) : ' ';
    });
}

function cleanHtmlText(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function slugifyName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function compareVersionsDesc(a: string, b: string): number {
  const split = (v: string): { nums: number[]; suffix: string } => {
    const m = /^(\d+(?:\.\d+)*)([a-z]*)$/i.exec(v.trim());
    const nums = (m?.[1] ?? '0').split('.').map((p) => Number(p) || 0);
    return { nums, suffix: (m?.[2] ?? '').toLowerCase() };
  };
  const pa = split(a);
  const pb = split(b);
  const len = Math.max(pa.nums.length, pb.nums.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (pb.nums[i] ?? 0) - (pa.nums[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return pb.suffix.localeCompare(pa.suffix);
}

/**
 * Ekstrak senarai URL `/patch-notes/advanced/<version>` daripada sitemap XML.
 */
export function parseMlbbHubSitemap(xml: string, limit = 8): SitemapEntry[] {
  if (!xml || isBlockedPayloadText(xml)) return [];
  const entries: SitemapEntry[] = [];
  const seen = new Set<string>();

  const urlBlocks = xml.match(/<url\b[\s\S]*?<\/url>/gi) ?? [];
  for (const block of urlBlocks) {
    const loc = /<loc>\s*([^<\s]+)\s*<\/loc>/i.exec(block)?.[1]?.trim() ?? '';
    if (!loc) continue;
    let parsed: URL;
    try {
      parsed = new URL(loc);
    } catch {
      continue;
    }
    if (parsed.hostname !== 'mlbbhub.com' && parsed.hostname !== 'www.mlbbhub.com') continue;
    const match = /^\/patch-notes\/advanced\/([^/?#]+)\/?$/i.exec(parsed.pathname);
    if (!match?.[1]) continue;

    const canonical = `https://mlbbhub.com/patch-notes/advanced/${match[1]}`;
    if (seen.has(canonical)) continue;
    seen.add(canonical);

    const lastmodRaw = /<lastmod>\s*([^<\s]+)\s*<\/lastmod>/i.exec(block)?.[1]?.trim() ?? null;
    const lastmod = lastmodRaw && /^\d{4}-\d{2}-\d{2}/.test(lastmodRaw) ? lastmodRaw.slice(0, 10) : null;
    entries.push({ url: canonical, version: match[1], lastmod });
  }

  entries.sort((a, b) => {
    const dateDiff = (b.lastmod ?? '').localeCompare(a.lastmod ?? '');
    if (dateDiff !== 0) return dateDiff;
    return compareVersionsDesc(a.version, b.version);
  });

  return entries.slice(0, limit);
}

const GROUP_CATEGORY_MAP: readonly { label: string; category: AdvanceCategory }[] = [
  { label: 'New', category: 'NEW' },
  { label: 'Revamps', category: 'REVAMP' },
  { label: 'Revamp', category: 'REVAMP' },
  { label: 'Buffs', category: 'BUFF' },
  { label: 'Nerfs', category: 'NERF' },
  { label: 'Adjusts', category: 'ADJUST' },
];

function extractSummaryGroups(html: string): {
  categoryBySlug: Map<string, AdvanceCategory>;
  nameBySlug: Map<string, string>;
} {
  const categoryBySlug = new Map<string, AdvanceCategory>();
  const nameBySlug = new Map<string, string>();

  for (const { label, category } of GROUP_CATEGORY_MAP) {
    const re = new RegExp(`>${label}<\\/span><\\/p><ul[^>]*>([\\s\\S]*?)<\\/ul>`, 'i');
    const listHtml = re.exec(html)?.[1];
    if (!listHtml) continue;

    const items = listHtml.match(/<li\b[\s\S]*?<\/li>/gi) ?? [];
    for (const item of items) {
      const slug = /href="#hero-([a-z0-9-]+)"/i.exec(item)?.[1]?.toLowerCase();
      if (!slug) continue;
      const rawName = /<span[^>]*class="[^"]*truncate[^"]*"[^>]*>([\s\S]*?)<\/span>/i.exec(item)?.[1] ?? '';
      const name = cleanHtmlText(rawName);
      if (!categoryBySlug.has(slug)) categoryBySlug.set(slug, category);
      if (name && !nameBySlug.has(slug)) nameBySlug.set(slug, name);
    }
  }

  return { categoryBySlug, nameBySlug };
}

function extractBalancedDivInner(html: string, startIndex: number): string {
  const openTagEnd = html.indexOf('>', startIndex);
  if (openTagEnd === -1) return '';
  let depth = 1;
  let pos = openTagEnd + 1;
  const tagRe = /<\/?div\b/gi;
  tagRe.lastIndex = pos;

  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html)) !== null) {
    const isClose = m[0].toLowerCase().startsWith('</');
    depth += isClose ? -1 : 1;
    if (depth === 0) {
      return html.slice(openTagEnd + 1, m.index);
    }
  }
  return html.slice(openTagEnd + 1, Math.min(html.length, openTagEnd + 2400));
}

function extractHeroDetails(html: string, slug: string): string[] {
  const marker = `id="hero-${slug}-details"`;
  const idx = html.indexOf(marker);
  if (idx === -1) return [];
  const divStart = html.lastIndexOf('<div', idx);
  if (divStart === -1) return [];

  const inner = extractBalancedDivInner(html, divStart);
  if (!inner) return [];

  // Hanya pecahkan pada pemisah baris logik (bukan <div> dalaman antara label dan nilai)
  const withBreaks = inner
    .replace(/<\/(?:li|p|h[3-5]|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n');

  const lines: string[] = [];
  const seen = new Set<string>();
  const rawChunks = withBreaks.split('\n');

  for (let i = 0; i < rawChunks.length; i += 1) {
    const text = cleanHtmlText(rawChunks[i] ?? '');
    if (text.length < 3 || text.length > 260) continue;
    if (/^(?:expand|collapse|show|hide)\b/i.test(text)) continue;

    // Jika baris adalah label kemahiran pendek dan baris seterusnya ada nilai "→", gabungkan.
    const nextText = i + 1 < rawChunks.length ? cleanHtmlText(rawChunks[i + 1] ?? '') : '';
    let finalLine = text;
    if (
      text.length <= 64 &&
      !text.includes('→') &&
      nextText &&
      nextText.length <= 120 &&
      (nextText.includes('→') || /^\d/.test(nextText))
    ) {
      finalLine = `${text}: ${nextText}`;
      i += 1;
    }

    if (seen.has(finalLine)) continue;
    seen.add(finalLine);
    lines.push(finalLine);
    if (lines.length >= 12) break;
  }

  return lines;
}

function extractHeroSummary(html: string, slug: string): string {
  const marker = `id="hero-${slug}"`;
  const idx = html.indexOf(marker);
  if (idx === -1) return '';
  const slice = html.slice(idx, Math.min(html.length, idx + 3200));

  // Cari perenggan pertama sebelum butang Expand
  const cut = slice.indexOf(`id="hero-${slug}-details"`);
  const head = cut > 0 ? slice.slice(0, cut) : slice;
  const paras = [...head.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => cleanHtmlText(m[1] ?? ''))
    .filter((t) => t.length >= 12 && t.length <= 320 && !/^details?$/i.test(t));

  return paras[0] ?? '';
}

function extractNewHeroSummary(html: string, slug: string, name: string): { summary: string; details: string[] } {
  const articles = html.match(/<article\b[\s\S]*?<\/article>/gi) ?? [];
  for (const article of articles) {
    const text = cleanHtmlText(article);
    if (text.toLowerCase().includes(name.toLowerCase()) || text.toLowerCase().includes(slug)) {
      const cleaned = text.replace(new RegExp(`^[A-Z]{1,3}\\s+${name}\\s+(?:New|Revamp)\\s*`, 'i'), '').trim();
      const summary = (cleaned || text).slice(0, 280);
      return { summary, details: cleaned && cleaned !== summary ? [cleaned.slice(0, 400)] : [] };
    }
  }
  return { summary: `${name} tersedia untuk diuji pada Advance Server.`, details: [] };
}

function extractSystemChanges(html: string): AdvanceServerChange[] {
  const results: AdvanceServerChange[] = [];
  const seen = new Set<string>();
  const start = html.indexOf('System &amp; Battlefield');
  const altStart = start === -1 ? html.indexOf('System & Battlefield') : start;
  if (altStart === -1) return results;

  const endCandidates = [
    html.indexOf('FAQ', altStart),
    html.indexOf('More MLBB Resources', altStart),
  ].filter((n) => n > altStart);
  const end = endCandidates.length ? Math.min(...endCandidates) : Math.min(html.length, altStart + 16_000);
  const region = html.slice(altStart, end);

  const headingRe = /<h4\b[^>]*>([\s\S]*?)<\/h4>([\s\S]*?)(?=<h[34]\b|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = headingRe.exec(region)) !== null) {
    const title = cleanHtmlText(m[1] ?? '');
    if (!title || title.length < 3 || title.length > 72) continue;
    const slug = slugifyName(title);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);

    const bodyLines = [...(m[2] ?? '').matchAll(/<(?:p|li)\b[^>]*>([\s\S]*?)<\/(?:p|li)>/gi)]
      .map((p) => cleanHtmlText(p[1] ?? ''))
      .filter((t) => t.length >= 12 && t.length <= 280)
      .slice(0, 4);

    const summary = bodyLines[0] ?? 'Pelarasan sistem atau mod permainan Advance Server.';
    results.push({
      name: title,
      slug,
      kind: 'system',
      category: 'ADJUST',
      summary,
      details: bodyLines,
    });
    if (results.length >= 6) break;
  }

  return results;
}

function extractJsonLdDate(html: string): string | null {
  const m = /"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})/i.exec(html);
  return m?.[1] ?? null;
}

function extractHeadline(html: string, fallbackVersion: string): string {
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1];
  if (h1) {
    const clean = cleanHtmlText(h1);
    if (clean) return clean;
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  if (titleTag) {
    const clean = cleanHtmlText(titleTag).replace(/\s*\|\s*MLBBHub.*$/i, '');
    if (clean) return clean;
  }
  return `MLBB Patch ${fallbackVersion} (Advance Server)`;
}

/**
 * Huraikan halaman HTML `/patch-notes/advanced/<version>` daripada MLBB Hub
 * ke bentuk `AdvanceServerPayload`.
 */
export function parseMlbbHubAdvanceHtml(
  html: string,
  meta: {
    url: string;
    version: string;
    lastmod?: string | null;
    recentPosts?: AdvancePostMeta[];
  }
): AdvanceServerPayload {
  if (!html || isBlockedPayloadText(html)) {
    return {
      available: false,
      experimental: true,
      source: MLBBHUB_SOURCE_LABEL,
      source_url: meta.url,
      source_type: 'none',
      data_status: 'unavailable',
      is_stale: false,
      fetched_at: new Date().toISOString(),
      patch_version: meta.version,
      date: meta.lastmod ?? null,
      title: null,
      post_url: meta.url,
      is_manual: false,
      count: 0,
      changes: [],
      recent_posts: meta.recentPosts ?? [],
      last_error_code: 'blocked_content',
      reason: 'blocked_content',
      message: 'Respons MLBB Hub kelihatan disekat atau bukan HTML nota patch yang sah.',
    };
  }

  const title = extractHeadline(html, meta.version);
  const patchVersion = VERSION_RE.exec(title)?.[1] ?? meta.version;
  const date = extractJsonLdDate(html) ?? meta.lastmod ?? null;

  const { categoryBySlug, nameBySlug } = extractSummaryGroups(html);
  const changes: AdvanceServerChange[] = [];
  const seenSlugs = new Set<string>();

  for (const [slug, category] of categoryBySlug.entries()) {
    if (slug === 'changes' || slug === 'changes-heading' || slug.endsWith('-kit')) continue;
    if (seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);

    const displayName =
      nameBySlug.get(slug) ??
      slug
        .split('-')
        .map((part) => (part ? part[0]!.toUpperCase() + part.slice(1) : ''))
        .join(' ');

    if (category === 'NEW') {
      const heroInfo = extractNewHeroSummary(html, slug, displayName);
      changes.push({
        name: displayName,
        slug,
        kind: 'hero',
        category,
        summary: heroInfo.summary,
        details: heroInfo.details,
      });
      continue;
    }

    const details = extractHeroDetails(html, slug);
    const rawSummary = extractHeroSummary(html, slug);
    const summary =
      rawSummary ||
      details[0] ||
      `${displayName} menerima pelarasan ${category.toLowerCase()} pada Advance Server.`;

    changes.push({
      name: displayName,
      slug,
      kind: 'hero',
      category,
      summary,
      details: details.length ? details : [summary],
    });
  }

  const systemChanges = extractSystemChanges(html);
  for (const sys of systemChanges) {
    changes.push(sys);
  }

  const excerptParts = changes.slice(0, 6).map((c) => `${c.name} (${c.category}): ${c.summary}`);
  const rawExcerpt = excerptParts.join(' · ').slice(0, 560);

  return {
    available: changes.length > 0,
    experimental: true,
    source: MLBBHUB_SOURCE_LABEL,
    source_url: meta.url,
    source_type: 'mlbbhub_advance',
    data_status: changes.length > 0 ? 'fresh' : 'unavailable',
    is_stale: false,
    fetched_at: new Date().toISOString(),
    patch_version: patchVersion,
    date,
    title,
    post_url: meta.url,
    is_manual: false,
    count: changes.length,
    changes,
    recent_posts: meta.recentPosts ?? [],
    ...(rawExcerpt ? { raw_excerpt: rawExcerpt } : {}),
    last_error_code: changes.length > 0 ? null : 'no_posts',
    ...(changes.length === 0
      ? {
          reason: 'no_posts',
          message: 'Tiada senarai perubahan hero dapat diekstrak daripada halaman Advance Server MLBB Hub.',
        }
      : {}),
  };
}

async function fetchPublicText(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      headers: {
        'User-Agent': MLBBHUB_UA,
        Accept: 'text/html,application/xml,text/xml;q=0.9,*;q=0.5',
        'Accept-Language': 'en-US,en;q=0.8',
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`MLBB Hub HTTP ${response.status}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tarik nota patch Advance Server terkini daripada sitemap + halaman publik
 * MLBB Hub. Gagal secara senyap dengan payload `available: false` supaya
 * pemanggil boleh jatuh ke sumber sekunder atau cache lama.
 */
export async function fetchMlbbHubAdvanceNotes(options: {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
} = {}): Promise<AdvanceServerPayload> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;

  try {
    const sitemapXml = await fetchPublicText(MLBBHUB_SITEMAP_URL, fetchImpl, timeoutMs);
    const entries = parseMlbbHubSitemap(sitemapXml, 8);
    if (!entries.length) {
      return {
        available: false,
        experimental: true,
        source: MLBBHUB_SOURCE_LABEL,
        source_url: MLBBHUB_SITEMAP_URL,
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
        last_error_code: 'no_posts',
        reason: 'no_posts',
        message: 'Sitemap MLBB Hub tidak mengandungi pautan /patch-notes/advanced/.',
      };
    }

    const recentPosts: AdvancePostMeta[] = entries.map((entry) => ({
      title: `Patch ${entry.version} (Advance Server)`,
      version: entry.version,
      date: entry.lastmod,
      url: entry.url,
    }));

    // Cuba sehingga 2 halaman terbaharu jika halaman pertama belum ada perubahan hero.
    for (const candidate of entries.slice(0, 2)) {
      try {
        const html = await fetchPublicText(candidate.url, fetchImpl, timeoutMs);
        const parsed = parseMlbbHubAdvanceHtml(html, {
          url: candidate.url,
          version: candidate.version,
          lastmod: candidate.lastmod,
          recentPosts,
        });
        if (parsed.available) return parsed;
      } catch {
        // Cuba entri seterusnya
      }
    }

    return {
      available: false,
      experimental: true,
      source: MLBBHUB_SOURCE_LABEL,
      source_url: MLBBHUB_SITEMAP_URL,
      source_type: 'none',
      data_status: 'unavailable',
      is_stale: false,
      fetched_at: new Date().toISOString(),
      patch_version: entries[0]?.version ?? null,
      date: entries[0]?.lastmod ?? null,
      title: null,
      post_url: entries[0]?.url ?? null,
      is_manual: false,
      count: 0,
      changes: [],
      recent_posts: recentPosts,
      last_error_code: 'no_posts',
      reason: 'no_posts',
      message: 'Halaman Advance Server terkini MLBB Hub tidak dapat dihuraikan.',
    };
  } catch (error) {
    return {
      available: false,
      experimental: true,
      source: MLBBHUB_SOURCE_LABEL,
      source_url: MLBBHUB_SITEMAP_URL,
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
      message: `Gagal mencapai MLBB Hub: ${String(error).slice(0, 120)}`,
    };
  }
}
