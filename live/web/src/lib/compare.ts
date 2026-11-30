/**
 * Logik tulen untuk halaman Compare (/compare).
 *
 * Semua fungsi di sini tulen: tiada React, tiada DOM, tiada network.
 * Halaman `ComparePage` memuat data (meta live, arkib, matriks counter)
 * kemudian memanggil fungsi-fungsi ini untuk mengira keputusan.
 *
 * Dua mod dalam satu halaman:
 *   A. Hero vs Hero       -> ?a=<slug>&b=<slug>
 *   B. Patch Time-Machine -> ?hero=<slug>&from=<versi>&to=<versi>
 */
import {
  compareVersions,
  heroSlug,
  type ArchiveHeroChange,
  type ArchiveIndex,
} from '../data/archive';
import type { CounterEdge } from '../data/client';

/** Mod perbandingan yang aktif pada halaman /compare. */
export type CompareMode = 'hero' | 'patch';

/**
 * Parameter query yang dibaca halaman.
 *
 * `null` bermakna kunci tiada dalam URL. Nilai kosong ("" ) bermakna kunci
 * hadir tetapi belum ada pilihan - ia masih mengikat mod.
 */
export interface CompareParams {
  a?: string | null;
  b?: string | null;
  hero?: string | null;
  from?: string | null;
  to?: string | null;
  mode?: string | null;
}

/**
 * Deteksi mod daripada parameter URL.
 *
 * Jika parameter `mode` sah (hero|patch), ia menang. Tanpa `mode`, mod
 * dikesan daripada parameter yang hadir: `a`/`b` -> mod hero,
 * `hero`/`from`/`to` -> mod patch. Kunci hadir dengan nilai kosong masih
 * dikira (pengguna sudah mula memilih dalam mod itu).
 */
export function detectMode(params: CompareParams): CompareMode {
  const explicit = (params.mode ?? '').trim().toLowerCase();
  if (explicit === 'hero' || explicit === 'patch') return explicit;

  if (params.a !== undefined && params.a !== null) return 'hero';
  if (params.b !== undefined && params.b !== null) return 'hero';
  if (params.hero !== undefined && params.hero !== null) return 'patch';
  if (params.from !== undefined && params.from !== null) return 'patch';
  if (params.to !== undefined && params.to !== null) return 'patch';

  return 'hero';
}

// ------------------------------------------------------------------ counter

/** Satu arah hubungan counter: "from" countering "to". */
export interface CounterDirection {
  from: string;
  to: string;
  strength: number | null;
  advantage: number | null;
  source: string | null;
}

/** Hubungan counter antara dua hero (arah utama + arah songsang). */
export interface CounterRelationship {
  /** 'a' kalau A yang countering B, 'b' kalau B yang countering A. */
  side: 'a' | 'b';
  /** Hero yang countering. */
  winner: string;
  /** Hero yang dicounter. */
  loser: string;
  strength: number | null;
  advantage: number | null;
  source: string | null;
  /** Arah songsang jika ada (contoh: ada A->B dan B->A). */
  reverse: CounterDirection | null;
}

function num(value: number | null | undefined): number | null {
  return value === null || value === undefined || !Number.isFinite(value) ? null : value;
}

function toDirection(edge: CounterEdge): CounterDirection {
  return {
    from: edge.from,
    to: edge.to,
    strength: num(edge.strength),
    advantage: num(edge.advantage),
    source: edge.source ?? null,
  };
}

/**
 * Edge mana yang lebih kuat apabila dua arah wujud.
 * Kelebihan (advantage) didahulukan; kemudian kekuatan (strength).
 * Tanpa kedua-duanya, arah A->B dianggap menang.
 */
function prefersForward(forward: CounterEdge, backward: CounterEdge): boolean {
  const forwardAdvantage = num(forward.advantage);
  const backwardAdvantage = num(backward.advantage);
  if (forwardAdvantage !== null && backwardAdvantage !== null) {
    return forwardAdvantage >= backwardAdvantage;
  }

  const forwardStrength = num(forward.strength);
  const backwardStrength = num(backward.strength);
  if (forwardStrength !== null && backwardStrength !== null) {
    return forwardStrength >= backwardStrength;
  }

  return true;
}

/**
 * Cari hubungan counter antara dua hero (slug).
 *
 * Lookup dibuat dalam DUA arah: a->b dan b->a. Jika kedua-duanya wujud,
 * yang lebih kuat dijadikan arah utama dan yang lain disimpan sebagai
 * `reverse`. Pulang `null` jika tiada mana-mana edge - halaman kemudian
 * narrated dengan jujur, bukan mengarang hubungan.
 */
export function counterBetween(
  edges: readonly CounterEdge[],
  a: string,
  b: string
): CounterRelationship | null {
  const left = (a ?? '').trim().toLowerCase();
  const right = (b ?? '').trim().toLowerCase();
  if (!left || !right || left === right) return null;

  let forward: CounterEdge | null = null;
  let backward: CounterEdge | null = null;

  for (const edge of edges) {
    const from = (edge.from ?? '').trim().toLowerCase();
    const to = (edge.to ?? '').trim().toLowerCase();
    if (from === left && to === right) {
      if (!forward) forward = edge;
    } else if (from === right && to === left) {
      if (!backward) backward = edge;
    }
  }

  if (!forward && !backward) return null;

  const primary =
    forward && backward ? (prefersForward(forward, backward) ? forward : backward) : forward ?? backward;
  if (!primary) return null;

  const reverse = primary === forward ? backward : forward;

  return {
    side: primary.from.trim().toLowerCase() === left ? 'a' : 'b',
    winner: primary.from,
    loser: primary.to,
    strength: num(primary.strength),
    advantage: num(primary.advantage),
    source: primary.source ?? null,
    reverse: reverse ? toDirection(reverse) : null,
  };
}

// -------------------------------------------------------------------- delta

/**
 * Selisih win rate bertanda antara A dan B.
 *
 * Positif = A lebih tinggi (lebih baik). `null` jika salah satu kadar
 * tiada - tiada delta boleh dikira dengan jujur.
 */
export function winRateDelta(
  a: number | null | undefined,
  b: number | null | undefined
): number | null {
  const left = num(a);
  const right = num(b);
  if (left === null || right === null) return null;
  // Bulatkan kepada dua decimal supaya beza terapung hilang.
  return Math.round((left - right) * 100) / 100;
}

// ------------------------------------------------------------------ arkib

/** Kategori perubahan untuk kiraan ringkasan. */
export type ChangeCategory = 'buff' | 'nerf' | 'adjust' | 'rework' | 'other';

/**
 * Normalkan `change_type` arkib kepada kategori ringkas.
 * "New" (hero keluaran) bukan perubahan imbangan, jadi ia dikira sebagai
 * "other" - ia masih dipapar dalam senarai, tetapi bukan buff/nerf.
 */
export function changeCategory(changeType: string): ChangeCategory {
  const key = (changeType ?? '').toLowerCase();
  if (key.includes('buff')) return 'buff';
  if (key.includes('nerf')) return 'nerf';
  if (key.includes('rework') || key.includes('revamp')) return 'rework';
  if (key.includes('adjust')) return 'adjust';
  return 'other';
}

/**
 * Semua perubahan hero yang versinya berada DALAM julat [from, to].
 *
 * Versi diikutkan secara numerik (2.2.16 > 2.2.9), dan julat tidak
 * bergantung pada arah: `from`/`to` yang diberi terbalik memberi
 * keputusan yang sama. Hasil disusun menaik (lama ke baru).
 */
export function changesBetween(
  changes: readonly ArchiveHeroChange[],
  from: string,
  to: string
): ArchiveHeroChange[] {
  const ascending = compareVersions(from, to) <= 0;
  const lower = ascending ? from : to;
  const upper = ascending ? to : from;

  return changes
    .filter(
      (change) =>
        compareVersions(change.version, lower) >= 0 && compareVersions(change.version, upper) <= 0
    )
    .sort((left, right) => compareVersions(left.version, right.version));
}

/** Ringkasan perubahan balance dalam satu julat patch. */
export interface ChangeSummary {
  buffs: number;
  nerfs: number;
  adjusts: number;
  rewarks: number;
  /** Jumlah perubahan balance (buff + nerf + adjust + rework). */
  total: number;
}

/**
 * Kira buff / nerf / adjust / rework dalam senarai perubahan.
 *
 * `total` ialah jumlah keempat-empat kategori - baris "New" (hero
 * keluaran) bukan perubahan imbangan, jadi ia tidak dikira.
 */
export function summarizeChanges(changes: readonly ArchiveHeroChange[]): ChangeSummary {
  const summary: ChangeSummary = { buffs: 0, nerfs: 0, adjusts: 0, rewarks: 0, total: 0 };

  for (const change of changes) {
    switch (changeCategory(change.change_type)) {
      case 'buff':
        summary.buffs += 1;
        break;
      case 'nerf':
        summary.nerfs += 1;
        break;
      case 'adjust':
        summary.adjusts += 1;
        break;
      case 'rework':
        summary.rewarks += 1;
        break;
      default:
        break;
    }
  }

  summary.total = summary.buffs + summary.nerfs + summary.adjusts + summary.rewarks;
  return summary;
}

/**
 * Perubahan TERKINI untuk satu hero.
 *
 * Versi diikutkan secara numerik (bukan abjad), jadi 2.2.16 dianggap lebih
 * baru daripada 2.2.9 walaupun abjad sebaliknya.
 */
export function latestChangeForHero(
  changes: readonly ArchiveHeroChange[]
): ArchiveHeroChange | null {
  let latest: ArchiveHeroChange | null = null;

  for (const change of changes) {
    if (!latest || compareVersions(change.version, latest.version) > 0) latest = change;
  }

  return latest;
}

/**
 * Semua perubahan arkib untuk satu hero.
 *
 * Kunci arkib ialah nama hero huruf kecil; slug digunakan sebagai
 * sandaran untuk sumber yang melabelkan hero dengan slug.
 */
export function heroChangeList(archive: ArchiveIndex, heroName: string): ArchiveHeroChange[] {
  const name = (heroName ?? '').trim().toLowerCase();
  if (!name) return [];

  const direct = archive.heroChangesByHero.get(name);
  if (direct && direct.length > 0) return direct;

  return archive.heroChangesByHero.get(heroSlug(name)) ?? [];
}

/** Susun versi patch menurun (terbaharu dahulu). */
export function sortVersionsDesc(versions: readonly string[]): string[] {
  return [...versions].sort((left, right) => compareVersions(right, left));
}

/** Potong teks panjang dengan ellipsis - untuk ringkasan perubahan. */
export function truncateDetail(detail: string, max = 140): string {
  const value = (detail ?? '').trim();
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}
