// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { createElement } from 'react';

import { indexArchive, type ArchiveCore, type ArchiveHeroChange } from '../src/data/archive';
import type { CounterEdge } from '../src/data/client';
import {
  changesBetween,
  counterBetween,
  detectMode,
  heroChangeList,
  latestChangeForHero,
  sortVersionsDesc,
  summarizeChanges,
  truncateDetail,
  winRateDelta,
} from '../src/lib/compare';

// ------------------------------------------------------------------ fixtures

const EDGE_A_TO_B: CounterEdge[] = [
  { from: 'fanny', to: 'ling', strength: 0.42, advantage: 3.5, source: 'MLBBDex' },
];

const EDGE_B_TO_A: CounterEdge[] = [
  { from: 'ling', to: 'fanny', strength: 0.31, advantage: 2.2, source: 'MLBBDex' },
];

const EDGES_BOTH: CounterEdge[] = [...EDGE_A_TO_B, ...EDGE_B_TO_A];

function change(overrides: Partial<ArchiveHeroChange> = {}): ArchiveHeroChange {
  return {
    version: '2.2.16',
    date: '2026-10-14',
    hero: 'Fanny',
    change_type: 'Buff',
    detail: 'Skill 1 damage +8%',
    source: 'MLBBDex',
    old_value: '',
    new_value: '',
    ...overrides,
  };
}

/** Disusun sengaja tidakreterus - 2.2.16 dahulu supaya urutan abjad salah. */
const CHANGES: ArchiveHeroChange[] = [
  change({ version: '2.2.16', change_type: 'Nerf', detail: 'Passive cooldown +2s' }),
  change({ version: '2.2.9', date: '2026-08-01', change_type: 'Buff', detail: 'Skill 1 damage +8%' }),
  change({ version: '2.2.23', date: '2026-11-11', change_type: 'Adjust', detail: 'Base HP +50' }),
  change({ version: '1.9.2', date: '2025-01-01', change_type: 'Buff', detail: 'Perubahan lama' }),
];

const ARCHIVE_CORE: ArchiveCore = {
  manifest: {
    generated_at: '2026-11-20',
    source: 'MLBBDex mirror',
    counts: {
      patches: 3,
      hero_changes: 3,
      item_changes: 0,
      heroes: 1,
      items: 0,
      reference_tables: 0,
      documents: 0,
      systems: 0,
      images: 0,
    },
  },
  season: {},
  patches: [
    {
      version: '2.2.9',
      date: '2026-08-01',
      source: 'test',
      hero_change_count: 1,
      item_change_count: 0,
      types: [{ type: 'Buff', count: 1 }],
    },
    {
      version: '2.2.16',
      date: '2026-10-14',
      source: 'test',
      hero_change_count: 1,
      item_change_count: 0,
      types: [{ type: 'Nerf', count: 1 }],
    },
    {
      version: '2.2.23',
      date: '2026-11-11',
      source: 'test',
      hero_change_count: 1,
      item_change_count: 0,
      types: [{ type: 'Adjust', count: 1 }],
    },
  ],
  hero_changes: [
    change({
      version: '2.2.9',
      date: '2026-08-01',
      change_type: 'Buff',
      detail: 'Skill 1 damage +8%',
      old_value: '100',
      new_value: '108',
    }),
    change({
      version: '2.2.16',
      date: '2026-10-14',
      change_type: 'Nerf',
      detail: 'Passive cooldown +2s',
    }),
    change({
      version: '2.2.23',
      date: '2026-11-11',
      change_type: 'Adjust',
      detail: 'Base HP +50',
    }),
  ],
  item_changes: [],
  heroes: [],
  items: [],
};

// ------------------------------------------------------------- counterBetween

describe('counterBetween', () => {
  it('cari edge a->b', () => {
    const result = counterBetween(EDGE_A_TO_B, 'fanny', 'ling');
    expect(result).not.toBeNull();
    expect(result?.side).toBe('a');
    expect(result?.winner).toBe('fanny');
    expect(result?.loser).toBe('ling');
    expect(result?.strength).toBe(0.42);
    expect(result?.advantage).toBe(3.5);
    expect(result?.source).toBe('MLBBDex');
  });

  it('cari edge b->a', () => {
    const result = counterBetween(EDGE_B_TO_A, 'fanny', 'ling');
    expect(result).not.toBeNull();
    expect(result?.side).toBe('b');
    expect(result?.winner).toBe('ling');
    expect(result?.loser).toBe('fanny');
    expect(result?.advantage).toBe(2.2);
  });

  it('pulang null bila tiada edge langsung', () => {
    expect(counterBetween(EDGE_A_TO_B, 'fanny', 'gusion')).toBeNull();
    expect(counterBetween([], 'fanny', 'ling')).toBeNull();
  });

  it('dua arah: yang lebih kuat jadi arah utama, yang lain jadi reverse', () => {
    const result = counterBetween(EDGES_BOTH, 'fanny', 'ling');
    expect(result?.side).toBe('a');
    expect(result?.winner).toBe('fanny');
    expect(result?.reverse?.from).toBe('ling');
    expect(result?.reverse?.to).toBe('fanny');
    expect(result?.reverse?.advantage).toBe(2.2);
  });

  it('lumpuhkan huruf besar dan ruang', () => {
    const result = counterBetween(EDGE_A_TO_B, ' Fanny ', 'LING');
    expect(result?.winner).toBe('fanny');
  });

  it('hero yang sama tidak menghasilkan hubungan', () => {
    expect(counterBetween(EDGES_BOTH, 'fanny', 'fanny')).toBeNull();
  });
});

// -------------------------------------------------------------- winRateDelta

describe('winRateDelta', () => {
  it('selisih bertanda - positif bermakna A lebih tinggi', () => {
    expect(winRateDelta(52.5, 49.3)).toBe(3.2);
    expect(winRateDelta(49.3, 52.5)).toBe(-3.2);
    expect(winRateDelta(50, 50)).toBe(0);
  });

  it('null bila salah satu kadar tiada', () => {
    expect(winRateDelta(null, 49.3)).toBeNull();
    expect(winRateDelta(52.5, null)).toBeNull();
    expect(winRateDelta(null, null)).toBeNull();
  });
});

// ------------------------------------------------------------- changesBetween

describe('changesBetween', () => {
  it('hanya perubahan di dalam julat', () => {
    const result = changesBetween(CHANGES, '2.2.9', '2.2.16');
    expect(result.map((entry) => entry.version)).toEqual(['2.2.9', '2.2.16']);
  });

  it('susun versi secara numerik (2.2.16 selepas 2.2.9)', () => {
    const result = changesBetween(CHANGES, '2.2.9', '2.2.23');
    expect(result.map((entry) => entry.version)).toEqual(['2.2.9', '2.2.16', '2.2.23']);
  });

  it('berfungsi apabila from/to diberi terbalik', () => {
    const result = changesBetween(CHANGES, '2.2.16', '2.2.9');
    expect(result.map((entry) => entry.version)).toEqual(['2.2.9', '2.2.16']);
  });

  it('tidak mengubah senarai asal', () => {
    const before = CHANGES.map((entry) => entry.version);
    changesBetween(CHANGES, '2.2.9', '2.2.23');
    expect(CHANGES.map((entry) => entry.version)).toEqual(before);
  });
});

// ----------------------------------------------------------- summarizeChanges

describe('summarizeChanges', () => {
  it('kira buff / nerf / adjust / rework', () => {
    const summary = summarizeChanges([
      change({ change_type: 'Buff' }),
      change({ change_type: 'Buff' }),
      change({ change_type: 'Nerf' }),
      change({ change_type: 'Adjust' }),
      change({ change_type: 'Rework' }),
      change({ change_type: 'Revamp' }),
    ]);
    expect(summary.buffs).toBe(2);
    expect(summary.nerfs).toBe(1);
    expect(summary.adjusts).toBe(1);
    expect(summary.rewarks).toBe(2);
    expect(summary.total).toBe(6);
  });

  it('baris "New" bukan perubahan imbangan', () => {
    const summary = summarizeChanges([change({ change_type: 'New' })]);
    expect(summary.total).toBe(0);
  });

  it('senarai kosong memberi sifar', () => {
    expect(summarizeChanges([])).toEqual({ buffs: 0, nerfs: 0, adjusts: 0, rewarks: 0, total: 0 });
  });
});

// -------------------------------------------------------- latestChangeForHero

describe('latestChangeForHero', () => {
  it('pilih versi terkini secara numerik, bukan abjad', () => {
    const latest = latestChangeForHero(CHANGES);
    expect(latest?.version).toBe('2.2.23');
  });

  it('versi 2.2.16 lebih baharu daripada 2.2.9', () => {
    const latest = latestChangeForHero([
      change({ version: '2.2.9' }),
      change({ version: '2.2.16' }),
    ]);
    expect(latest?.version).toBe('2.2.16');
  });

  it('null bila tiada perubahan', () => {
    expect(latestChangeForHero([])).toBeNull();
  });
});

// ----------------------------------------------------------------- detectMode

describe('detectMode', () => {
  it('mod hero bila a dan b hadir', () => {
    expect(detectMode({ a: '', b: '' })).toBe('hero');
    expect(detectMode({ a: 'fanny', b: 'ling' })).toBe('hero');
  });

  it('mod patch bila hero/from/to hadir', () => {
    expect(detectMode({ hero: '', from: '', to: '' })).toBe('patch');
    expect(detectMode({ hero: 'fanny', from: '2.2.9', to: '2.2.16' })).toBe('patch');
  });

  it('mode eksplisit menang', () => {
    expect(detectMode({ mode: 'patch', a: 'fanny' })).toBe('patch');
    expect(detectMode({ mode: 'hero', hero: 'fanny' })).toBe('hero');
  });

  it('tiada parameter langsung bermula dalam mod hero', () => {
    expect(detectMode({})).toBe('hero');
  });
});

// ------------------------------------------------------------------- utiliti

describe('helper arkib', () => {
  it('heroChangeList cari perubahan ikut nama hero', () => {
    const archive = indexArchive(ARCHIVE_CORE);
    const list = heroChangeList(archive, 'Fanny');
    expect(list).toHaveLength(3);
    expect(list[0]?.version).toBe('2.2.9');
  });

  it('heroChangeList kosong untuk hero tanpa sejarah', () => {
    const archive = indexArchive(ARCHIVE_CORE);
    expect(heroChangeList(archive, 'Gusion')).toEqual([]);
  });

  it('sortVersionsDesc susun versi patch menurun', () => {
    expect(sortVersionsDesc(['2.2.9', '2.2.16', '1.9.2', '2.2.23'])).toEqual([
      '2.2.23',
      '2.2.16',
      '2.2.9',
      '1.9.2',
    ]);
  });

  it('truncateDetail potong teks panjang', () => {
    expect(truncateDetail('pendek', 20)).toBe('pendek');
    expect(truncateDetail('x'.repeat(50), 10)).toHaveLength(10);
  });
});

// ----------------------------------------------------------------- komponen

const { HEROES, ALMANAC } = vi.hoisted(() => {
  const heroes = [
    {
      id: 'fanny',
      name: 'Fanny',
      title: 'Fist of Death',
      roles: ['Assassin'],
      lanes: ['Exp'],
      damage_type: 'Physical',
      attack_type: 'Melee',
      resource: 'Mana',
      portrait_url: null,
      icon_url: null,
      release_year: 2016,
      difficulty: 8,
      price: 32000,
      win_rate: 52.5,
      pick_rate: 1.4,
      ban_rate: 2.1,
      tier: 'A',
      tier_score: 0.81,
      rank_scope: 'all',
      rates_by_rank: null,
      speciality: ['Burst'],
      ratings: null,
    },
    {
      id: 'ling',
      name: 'Ling',
      title: 'Brawler of the Sands',
      roles: ['Fighter', 'Assassin'],
      lanes: ['Jungle'],
      damage_type: 'Physical',
      attack_type: 'Melee',
      resource: 'Mana',
      portrait_url: null,
      icon_url: null,
      release_year: 2018,
      difficulty: 9,
      price: 32000,
      win_rate: 49.3,
      pick_rate: 2.2,
      ban_rate: 3.4,
      tier: 'S+',
      tier_score: 1.02,
      rank_scope: 'all',
      rates_by_rank: null,
      speciality: ['Chase'],
      ratings: null,
    },
  ];

  return {
    HEROES: heroes,
    ALMANAC: {
      status: 'ready' as const,
      error: null,
      fromCache: false,
      heroes,
      manifest: null,
      deltas: null,
      snapshots: [],
      archive: null,
      archiveStatus: 'error' as const,
      archiveError: 'Arkib offline dalam ujian.',
      apiMeta: null,
      patchNotes: null,
      patchNotesStatus: 'error' as const,
      tournaments: null,
      tournamentsStatus: 'error' as const,
      reload: () => {},
      reloadArchive: () => {},
    },
  };
});

vi.mock('../src/data/AlmanacContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/data/AlmanacContext')>();
  const { indexArchive: buildIndex } = await import('../src/data/archive');

  return {
    ...actual,
    useAlmanac: vi.fn(() => ({ ...ALMANAC, archive: buildIndex(ARCHIVE_CORE) })),
  };
});

const { ComparePage } = await import('../src/pages/ComparePage');

function stubFetch(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        available: true,
        count: 1,
        edges: [{ from: 'fanny', to: 'ling', strength: 0.42, advantage: 3.5, source: 'MLBBDex' }],
        generated_at_utc: null,
      }),
    }))
  );
}

describe('ComparePage', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/compare');
  });

  it('tunjuk keadaan kosong bila tiada hero dipilih', async () => {
    stubFetch();
    window.history.replaceState({}, '', '/compare');
    render(createElement(ComparePage));

    expect(await screen.findByText(/Pilih dua hero untuk bermula/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hero vs Hero' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Patch Time-Machine' })).toBeTruthy();
  });

  it('baca dua hero daripada URL dan paparkan delta win rate', async () => {
    stubFetch();
    window.history.replaceState({}, '', '/compare?a=fanny&b=ling');
    render(createElement(ComparePage));

    expect((await screen.findAllByText('Fanny')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Ling').length).toBeGreaterThan(0);

    const delta = document.querySelector('.delta--up');
    expect(delta).toBeTruthy();
    expect(delta?.textContent).toContain('+3,2');
  });

  it('paparkan hubungan counter dari API', async () => {
    stubFetch();
    window.history.replaceState({}, '', '/compare?a=fanny&b=ling');
    render(createElement(ComparePage));

    expect(await screen.findByText(/countering/i)).toBeTruthy();
  });

  it('time-machine patch memaparkan perubahan dalam julat sahaja', async () => {
    stubFetch();
    window.history.replaceState({}, '', '/compare?hero=fanny&from=2.2.9&to=2.2.16');
    render(createElement(ComparePage));

    expect(await screen.findByText(/Skill 1 damage \+8%/)).toBeTruthy();
    expect(screen.getByText(/Passive cooldown/)).toBeTruthy();
    expect(screen.queryByText(/Base HP \+50/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Patch Time-Machine' }).getAttribute('aria-pressed')).toBe(
      'true'
    );
  });
});
