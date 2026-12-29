/**
 * Pengambil statistik rank langsung daripada portal rasmi mobilelegends.com/rank.
 *
 * Jika sumber rasmi gagal diakses, disekat, atau tidak mengembalikan baris yang
 * sah, pemanggil akan jatuh kembali (fallback) kepada cermin MLBBDex sedia ada.
 */

import { tierFromScore, tierScore } from '../../../../packages/shared/tier';
import type { DatasetPayload } from '../types';

export const OFFICIAL_RANK_URL = 'https://www.mobilelegends.com/rank';

export interface OfficialHeroRate {
  name: string;
  slug: string;
  win_rate: number | null;
  pick_rate: number | null;
  ban_rate: number | null;
}

export interface OfficialRankResult {
  ok: boolean;
  sourceUrl: string;
  fetchedAt: string;
  rates: OfficialHeroRate[];
  error?: string;
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toPercent(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const n =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string'
        ? Number(raw.replace('%', '').trim())
        : Number.NaN;
  if (!Number.isFinite(n) || n < 0) return null;
  // Portal Moonton kadangkala memulangkan nisbah 0..1 (cth 0.5234) dan bukan 52.34
  const pct = n <= 1 && n > 0 ? n * 100 : n;
  return pct <= 100 ? Math.round(pct * 100) / 100 : null;
}

function collectRatesFromObject(node: unknown, out: Map<string, OfficialHeroRate>, depth = 0): void {
  if (!node || depth > 8) return;
  if (Array.isArray(node)) {
    for (const item of node) collectRatesFromObject(item, out, depth + 1);
    return;
  }
  if (typeof node !== 'object') return;

  const rec = node as Record<string, unknown>;
  const name =
    typeof rec.name === 'string'
      ? rec.name.trim()
      : typeof rec.hero_name === 'string'
        ? rec.hero_name.trim()
        : '';

  const winRaw = rec.main_hero_win_rate ?? rec.win_rate ?? rec.winRate;
  const pickRaw = rec.main_hero_appearance_rate ?? rec.pick_rate ?? rec.pickRate;
  const banRaw = rec.main_hero_ban_rate ?? rec.ban_rate ?? rec.banRate;

  if (name && (winRaw !== undefined || pickRaw !== undefined || banRaw !== undefined)) {
    const slug = slugify(name);
    const win_rate = toPercent(winRaw);
    const pick_rate = toPercent(pickRaw);
    const ban_rate = toPercent(banRaw);
    if (slug && (win_rate !== null || pick_rate !== null || ban_rate !== null)) {
      out.set(slug, { name, slug, win_rate, pick_rate, ban_rate });
      return;
    }
  }

  for (const val of Object.values(rec)) {
    if (val && typeof val === 'object') {
      collectRatesFromObject(val, out, depth + 1);
    }
  }
}

/** Cuba ekstrak data rank daripada JSON mentah atau payload SSR HTML. */
export function parseOfficialRankPayload(raw: string): OfficialHeroRate[] {
  const out = new Map<string, OfficialHeroRate>();
  const trimmed = (raw || '').trim();
  if (!trimmed) return [];

  // 1. JSON terus
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      collectRatesFromObject(JSON.parse(trimmed), out);
      return [...out.values()];
    } catch {
      return [];
    }
  }

  // 2. HTML dengan blok __NEXT_DATA__ atau __INITIAL_STATE__
  const nextData = trimmed.match(/<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (nextData?.[1]) {
    try {
      collectRatesFromObject(JSON.parse(nextData[1]), out);
    } catch {
      // abaikan JSON tidak sah
    }
  }

  const ldScripts = trimmed.matchAll(/<script[^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const match of ldScripts) {
    if (!match[1]) continue;
    try {
      collectRatesFromObject(JSON.parse(match[1]), out);
    } catch {
      // abaikan blok bukan rank
    }
  }

  return [...out.values()];
}

export async function fetchOfficialRankRates(
  url = OFFICIAL_RANK_URL,
  timeoutMs = 8000
): Promise<OfficialRankResult> {
  const fetchedAt = new Date().toISOString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        Accept: 'application/json,text/html;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        sourceUrl: url,
        fetchedAt,
        rates: [],
        error: `HTTP ${response.status}`,
      };
    }

    const body = await response.text();
    const rates = parseOfficialRankPayload(body);

    if (rates.length < 30) {
      return {
        ok: false,
        sourceUrl: url,
        fetchedAt,
        rates: [],
        error: `Insufficient rank rows parsed (${rates.length})`,
      };
    }

    return {
      ok: true,
      sourceUrl: url,
      fetchedAt,
      rates,
    };
  } catch (error) {
    return {
      ok: false,
      sourceUrl: url,
      fetchedAt,
      rates: [],
      error: String(error).slice(0, 180),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tindih kadar Win/Pick/Ban pada dataset dengan data rasmi `mobilelegends.com/rank`
 * sambil mengekalkan metadata hero (potret, kemahiran, item, counter) daripada MLBBDex.
 */
export function applyOfficialRankOverlay(
  payload: DatasetPayload,
  official: OfficialRankResult
): { updated: number; applied: boolean } {
  if (!official.ok || official.rates.length === 0) {
    payload.manifest.warnings = [
      ...payload.manifest.warnings,
      `Official rank portal unavailable (${official.error ?? 'empty'}); using MLBBDex fallback.`,
    ];
    return { updated: 0, applied: false };
  }

  const bySlug = new Map<string, OfficialHeroRate>();
  for (const row of official.rates) {
    bySlug.set(row.slug, row);
  }

  let updated = 0;
  for (const hero of payload.heroes.heroes) {
    const match = bySlug.get(hero.id) ?? bySlug.get(slugify(hero.name));
    if (!match) continue;

    const prev = hero.stats;
    const win_rate = match.win_rate ?? prev?.win_rate ?? null;
    const pick_rate = match.pick_rate ?? prev?.pick_rate ?? null;
    const ban_rate = match.ban_rate ?? prev?.ban_rate ?? null;
    const score = tierScore({ win_rate, pick_rate, ban_rate });
    const tier = score === null ? prev?.tier ?? null : tierFromScore(score);

    const ratesByRank = prev?.rates_by_rank ? { ...prev.rates_by_rank } : {};
    ratesByRank.all = { win_rate, pick_rate, ban_rate, tier };

    hero.stats = {
      tier,
      win_rate,
      pick_rate,
      ban_rate,
      rank_scope: prev?.rank_scope ?? 'all',
      updated_at_utc: official.fetchedAt,
      rates_by_rank: ratesByRank,
    };
    updated += 1;
  }

  if (updated === 0) {
    payload.manifest.warnings = [
      ...payload.manifest.warnings,
      'Official rank portal returned zero matching hero slugs; kept MLBBDex rates.',
    ];
    return { updated: 0, applied: false };
  }

  payload.manifest.sources = [
    {
      name: 'Mobile Legends Official Rank Portal',
      url: official.sourceUrl,
      license: 'Moonton public stats (fallback: MLBBDex CC BY-SA 4.0)',
      retrieved_at_utc: official.fetchedAt,
      records: updated,
      status: 'ok',
    },
    ...payload.manifest.sources,
  ];

  // Kira semula ringkasan asas supaya purata WR/most banned/most picked kekal konsisten
  const rated = payload.heroes.heroes.filter(
    (h) => h.stats?.win_rate !== null && h.stats?.win_rate !== undefined
  );
  if (payload.manifest.rates_summary && rated.length > 0) {
    const avgWr =
      rated.reduce((sum, h) => sum + (h.stats?.win_rate ?? 0), 0) / rated.length;
    const mostBanned = [...rated]
      .filter((h) => h.stats?.ban_rate !== null)
      .sort((a, b) => (b.stats?.ban_rate ?? 0) - (a.stats?.ban_rate ?? 0))[0];
    const mostPicked = [...rated]
      .filter((h) => h.stats?.pick_rate !== null)
      .sort((a, b) => (b.stats?.pick_rate ?? 0) - (a.stats?.pick_rate ?? 0))[0];

    payload.manifest.rates_summary = {
      ...payload.manifest.rates_summary,
      measured_at_utc: official.fetchedAt,
      rated_heroes: rated.length,
      avg_win_rate: Math.round(avgWr * 100) / 100,
      most_banned: mostBanned
        ? {
            id: mostBanned.id,
            name: mostBanned.name,
            value: mostBanned.stats?.ban_rate ?? 0,
            win_rate: mostBanned.stats?.win_rate ?? null,
          }
        : payload.manifest.rates_summary.most_banned,
      most_picked: mostPicked
        ? {
            id: mostPicked.id,
            name: mostPicked.name,
            value: mostPicked.stats?.pick_rate ?? 0,
            win_rate: mostPicked.stats?.win_rate ?? null,
          }
        : payload.manifest.rates_summary.most_picked,
    };
  }

  return { updated, applied: true };
}
