// @vitest-environment jsdom
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

import {
  BUCKET_LABEL,
  CDR_CAP,
  ZERO_STATS,
  buildSummary,
  capCooldownReduction,
  decodeItemIds,
  encodeItemIds,
  findPassiveOverlaps,
  itemCategoryBuckets,
  mergeItemCatalogue,
  parseBonus,
  parseBuildPath,
  slugifyItem,
  sumStats,
  uniquePassiveName,
  type ArchiveItemLike,
  type BuildItem,
  type DatasetItemLike,
} from '../src/lib/build';

// ------------------------------------------------------------- data fixture
//
// Harga mesti konsisten dengan komponennya - "harga = komponen + combine
// fee". Fixture ini sengaja mengandungi komponen yang dikongsi supaya
// ujian penduaan komponen ada makna.

const ARCHIVE_ITEMS: ArchiveItemLike[] = [
  {
    item: 'Leather Jerkin',
    category: 'T1 Defense',
    price_gold: 220,
    build_path: 'Base component (shop)',
    unique_passives: '',
    image: 'archive/img/items/leather-jerkin.png',
  },
  {
    item: 'Dagger',
    category: 'T1 Attack',
    price_gold: 250,
    build_path: 'Base component (shop)',
    unique_passives: '',
    image: 'archive/img/items/dagger.png',
  },
  {
    item: 'Battle Hammer',
    category: 'T2 Attack',
    price_gold: 900,
    build_path: 'Base component (shop)',
    unique_passives: '',
    image: 'archive/img/items/battle-hammer.png',
  },
  {
    item: 'Legion Sword',
    category: 'T2 Attack',
    price_gold: 910,
    build_path: 'Leather Jerkin, Leather Jerkin (+470 combine fee)',
    unique_passives: '',
    image: 'archive/img/items/legion-sword.png',
  },
  {
    item: 'War Axe',
    category: 'T2 Attack',
    price_gold: 1560,
    build_path: 'Legion Sword, Dagger (+400 combine fee)',
    unique_passives: 'Fighting Spirit: Attacks grants 12 extra Physical Attack per second',
    image: 'archive/img/items/war-axe.png',
  },
  {
    item: 'Windtalker',
    category: 'T3 Attack',
    price_gold: 2150,
    build_path: 'Dagger, Battle Hammer (+1000 combine fee)',
    unique_passives: '',
    image: 'archive/img/items/windtalker.png',
  },
  {
    item: 'Blade of Despair',
    category: 'T3 Attack',
    price_gold: 3010,
    build_path: 'Legion Sword, Legion Sword (+1190 combine fee)',
    unique_passives: '',
    image: 'archive/img/items/blade-of-despair.png',
  },
  {
    item: 'Boots',
    category: 'T1 Movement',
    price_gold: 250,
    build_path: 'Base component (shop)',
    unique_passives: '',
    image: 'archive/img/items/boots.png',
  },
  {
    item: 'Magic Shoes',
    category: 'T3 Movement',
    price_gold: 690,
    build_path: 'Boots (+440 combine fee)',
    unique_passives: '',
    image: 'archive/img/items/magic-shoes.png',
  },
  {
    item: 'Magic Necklace',
    category: 'T1 Magic',
    price_gold: 120,
    build_path: 'Base component (shop)',
    unique_passives: '',
    image: 'archive/img/items/magic-necklace.png',
  },
  {
    item: 'Mystic Container',
    category: 'T1 Magic',
    price_gold: 220,
    build_path: 'Base component (shop)',
    unique_passives: '',
    image: 'archive/img/items/mystic-container.png',
  },
  {
    item: 'Chaos Staff',
    category: 'T2 Magic',
    price_gold: 450,
    build_path: 'Base component (shop)',
    unique_passives: '',
    image: 'archive/img/items/chaos-staff.png',
  },
  {
    item: 'Azure Blade',
    category: 'T2 Magic',
    price_gold: 600,
    build_path: 'Magic Necklace, Magic Necklace (+360 combine fee)',
    unique_passives: '',
    image: 'archive/img/items/azure-blade.png',
  },
  {
    item: 'Tome of Evil',
    category: 'T3 Magic',
    price_gold: 950,
    build_path: 'Mystic Container, Chaos Staff (+280 combine fee)',
    unique_passives: '',
    image: 'archive/img/items/tome-of-evil.png',
  },
];

const DATASET_ITEMS: DatasetItemLike[] = [
  {
    id: 'war-axe',
    name: 'War Axe',
    category: 'Attack',
    price: 1560,
    bonus: '+35 Physical Attack, +400 HP, +10% Cooldown Reduction',
    passive: 'Fighting Spirit: Attacks grants 12 extra Physical Attack per second',
    icon_url: null,
    summary: null,
  },
  {
    id: 'blade-of-despair',
    name: 'Blade of Despair',
    category: 'Attack',
    price: 3010,
    bonus: '+60 Physical Attack, +15% Crit Chance',
    passive: 'Fighting Spirit: Attacks grants 12 extra Physical Attack per second',
    icon_url: null,
    summary: null,
  },
  {
    id: 'azure-blade',
    name: 'Azure Blade',
    category: 'Magic',
    price: 600,
    bonus: '+15 Magic Attack, +35% Cooldown Reduction',
    passive: null,
    icon_url: null,
    summary: null,
  },
  {
    id: 'tome-of-evil',
    name: 'Tome of Evil',
    category: 'Magic',
    price: 950,
    bonus: '+60 Magic Attack, +20% Cooldown Reduction',
    passive: null,
    icon_url: null,
    summary: null,
  },
  {
    id: 'magic-shoes',
    name: 'Magic Shoes',
    category: 'Movement',
    price: 690,
    bonus: '+40 Movement Speed, +15 Magic Power, +10 Magic Penetration',
    passive: null,
    icon_url: null,
    summary: null,
  },
];

const CATALOGUE = mergeItemCatalogue(ARCHIVE_ITEMS, DATASET_ITEMS);

function itemById(id: string): BuildItem {
  const found = CATALOGUE.find((entry) => entry.id === id);
  if (!found) throw new Error(`item tiada dalam fixture: ${id}`);
  return found;
}

// ------------------------------------------------------------------ parseBonus

describe('parseBonus', () => {
  it('parse HP, Physical Attack dan Magic Attack', () => {
    const stats = parseBonus('+35 Physical Attack, +400 HP, +15 Magic Attack');
    expect(stats.hp).toBe(400);
    expect(stats.physicalAttack).toBe(35);
    expect(stats.magicAttack).toBe(15);
  });

  it('parse defense, attack speed, movement speed dan CDR', () => {
    const stats = parseBonus(
      '+40 Physical Defense, +20 Magic Defense, +10 Hybrid Defense, ' +
        '+12% Attack Speed, +40 Movement Speed, +10% Cooldown Reduction'
    );
    expect(stats.physicalDefense).toBe(40);
    expect(stats.magicDefense).toBe(20);
    expect(stats.hybridDefense).toBe(10);
    expect(stats.attackSpeed).toBe(12);
    expect(stats.movementSpeed).toBe(40);
    expect(stats.cooldownReduction).toBe(10);
  });

  it('parse lifesteal, penetration dan regen', () => {
    const stats = parseBonus(
      '+8% Hybrid Lifesteal, +10 Magic Penetration, +4 HP Regen, +25 Physical Penetration'
    );
    expect(stats.lifesteal).toBe(8);
    expect(stats.magicPenetration).toBe(10);
    expect(stats.hpRegen).toBe(4);
    expect(stats.physicalPenetration).toBe(25);
  });

  it('abaikan teks yang tidak dikenali', () => {
    const stats = parseBonus('+5 Mana Regen, definitely not a stat, +35 Physical Attack');
    expect(stats.physicalAttack).toBe(35);
    expect(stats.manaRegen).toBe(5);
    expect(stats).toEqual({ ...ZERO_STATS, manaRegen: 5, physicalAttack: 35 });
  });

  it('teks kosong atau null memberi stat kosong', () => {
    expect(parseBonus(null)).toEqual(ZERO_STATS);
    expect(parseBonus('')).toEqual(ZERO_STATS);
  });
});

// ---------------------------------------------------------------- had CDR

describe('capCooldownReduction', () => {
  it('hadkan pada 40%', () => {
    expect(capCooldownReduction(55)).toBe(CDR_CAP);
    expect(capCooldownReduction(35)).toBe(35);
    expect(capCooldownReduction(0)).toBe(0);
  });

  it('35% + 20% -> 40%', () => {
    const items = [itemById('azure-blade'), itemById('tome-of-evil')];
    const summary = buildSummary(items, null);
    expect(summary.cooldownReductionRaw).toBe(55);
    expect(summary.cooldownReduction).toBe(40);
    expect(summary.stats.cooldownReduction).toBe(40);
    expect(summary.cooldownReductionCapped).toBe(true);
  });

  it('tidak ditandai capped bila CDR di bawah had', () => {
    const summary = buildSummary([itemById('war-axe')], null);
    expect(summary.cooldownReduction).toBe(10);
    expect(summary.cooldownReductionCapped).toBe(false);
  });
});

// ------------------------------------------------------------------ passive

describe('uniquePassiveName', () => {
  it('ambil teks sebelum titik bertindih pertama', () => {
    expect(uniquePassiveName('Fighting Spirit: Attacks grants 12 extra PA per second')).toBe(
      'Fighting Spirit'
    );
  });

  it('null untuk passive kosong atau tanpa titik bertindih', () => {
    expect(uniquePassiveName(null)).toBeNull();
    expect(uniquePassiveName('')).toBeNull();
    expect(uniquePassiveName('Tiada nama')).toBeNull();
  });
});

describe('findPassiveOverlaps', () => {
  it('amaran bila dua item berkongsi passive yang sama', () => {
    const overlaps = findPassiveOverlaps([
      itemById('war-axe'),
      itemById('blade-of-despair'),
    ]);
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]?.passive).toBe('Fighting Spirit');
    expect(overlaps[0]?.items).toEqual(['War Axe', 'Blade of Despair']);
  });

  it('tiada amaran bila passive setiap item unik', () => {
    const overlaps = findPassiveOverlaps([itemById('war-axe'), itemById('azure-blade')]);
    expect(overlaps).toHaveLength(0);
  });

  it('item tanpa passive diabaikan', () => {
    const overlaps = findPassiveOverlaps([
      itemById('azure-blade'),
      itemById('tome-of-evil'),
      itemById('magic-shoes'),
    ]);
    expect(overlaps).toHaveLength(0);
  });
});

// ------------------------------------------------------------------- bucket

describe('itemCategoryBuckets', () => {
  it('"T3 Attack" -> Attack', () => {
    expect(itemCategoryBuckets('T3 Attack')).toEqual(['attack']);
    expect(BUCKET_LABEL.attack).toBe('Attack');
  });

  it('"T1 Movement" -> Movement', () => {
    expect(itemCategoryBuckets('T1 Movement')).toEqual(['movement']);
  });

  it('"T1 Jungling" -> Jungling/Roaming', () => {
    expect(itemCategoryBuckets('T1 Jungling')).toEqual(['junglingRoaming']);
    expect(BUCKET_LABEL.junglingRoaming).toBe('Jungling/Roaming');
  });

  it('"T1 Roaming" -> Jungling/Roaming', () => {
    expect(itemCategoryBuckets('T1 Roaming')).toEqual(['junglingRoaming']);
  });

  it('"T3 Attack/Magic" -> Attack DAN Magic', () => {
    expect(itemCategoryBuckets('T3 Attack/Magic')).toEqual(['attack', 'magic']);
  });

  it('kategori campuran masuk beberapa bucket', () => {
    expect(itemCategoryBuckets('T3 Attack/Magic/Defense')).toEqual([
      'attack',
      'magic',
      'defense',
    ]);
    expect(itemCategoryBuckets('Attack, Magic & Defense')).toEqual([
      'attack',
      'magic',
      'defense',
    ]);
  });

  it('kategori kosong tiada bucket', () => {
    expect(itemCategoryBuckets('')).toEqual([]);
  });
});

// --------------------------------------------------------------------- gold

describe('jumlah gold', () => {
  it('jumlah harga item betul', () => {
    const summary = buildSummary([itemById('war-axe'), itemById('azure-blade')], null);
    expect(summary.totalGold).toBe(1560 + 600);
    expect(summary.combineGold).toBe(400 + 360);
  });

  it('kos komponen unik ialah komponen + combine fee', () => {
    const summary = buildSummary([itemById('war-axe')], null);
    // Legion Sword (910) + Dagger (250) + fee 400
    expect(summary.componentGold).toBe(1160);
    expect(summary.combineGold).toBe(400);
    expect(summary.uniqueGold).toBe(1560);
  });

  it('komponen yang dikongsi antara item dikira sekali sahaja', () => {
    // War Axe (1x Dagger) dan Windtalker (1x Dagger) - Dagger dikongsi.
    const summary = buildSummary([itemById('war-axe'), itemById('windtalker')], null);
    const dagger = summary.components.find((entry) => entry.slug === 'dagger');
    expect(dagger?.copies).toBe(1);
    expect(dagger?.usedBy).toEqual(['War Axe', 'Windtalker']);
    expect(summary.sharedComponents.map((entry) => entry.slug)).toContain('dagger');
    // Harga item mengira Dagger dua kali, senarai komponen unik sekali sahaja.
    expect(summary.totalGold).toBe(1560 + 2150);
    expect(summary.uniqueGold).toBeLessThan(summary.totalGold);
    expect(summary.totalGold - summary.uniqueGold).toBe(250);
  });

  it('bilangan salinan komponen mengambil yang terbesar', () => {
    // Blade of Despair perlukan 2x Legion Sword, War Axe perlukan 1.
    const summary = buildSummary([itemById('war-axe'), itemById('blade-of-despair')], null);
    const legionSword = summary.components.find((entry) => entry.slug === 'legion-sword');
    expect(legionSword?.copies).toBe(2);
    expect(legionSword?.usedBy).toEqual(['War Axe', 'Blade of Despair']);
    expect(summary.sharedComponents.map((entry) => entry.slug)).toContain('legion-sword');
    expect(summary.uniqueGold).toBeLessThan(summary.totalGold);
  });

  it('gandaan komponen dalam satu item dikekalkan', () => {
    const summary = buildSummary([itemById('azure-blade')], null);
    const necklace = summary.components.find((entry) => entry.slug === 'magic-necklace');
    expect(necklace?.copies).toBe(2);
  });

  it('parse laluan build kenal combine fee', () => {
    expect(parseBuildPath('Legion Sword, Dagger (+400 combine fee)', 'War Axe')).toEqual({
      components: ['Legion Sword', 'Dagger'],
      combineFee: 400,
    });
    expect(parseBuildPath('Base component (shop)', 'Boots')).toEqual({
      components: ['Boots'],
      combineFee: 0,
    });
  });
});

// --------------------------------------------------------------------- stat

describe('sumStats', () => {
  it('jumlah bonus item dan stat emblem', () => {
    const stats = sumStats([itemById('war-axe')], {
      name: 'Tank',
      slug: 'tank',
      attributes: '+500 HP, +10 Hybrid Def, +4 HP Regen',
    });
    expect(stats.hp).toBe(400 + 500);
    expect(stats.hybridDefense).toBe(10);
    expect(stats.hpRegen).toBe(4);
    expect(stats.physicalAttack).toBe(35);
  });
});

// ---------------------------------------------------------------------- URL

describe('URL item list', () => {
  it('round-trip untuk 6 id item', () => {
    const ids = [
      'war-axe',
      'blade-of-despair',
      'boots',
      'magic-shoes',
      'azure-blade',
      'tome-of-evil',
    ];
    const encoded = encodeItemIds(ids);
    expect(encoded).toBe(ids.join('~'));
    expect(decodeItemIds(encoded)).toEqual(ids);
  });

  it('nama dengan koma tidak pecah (pemisah ~ bukan ,)', () => {
    const ids = ['miya, layla', 'berserker-s-fury'];
    const encoded = encodeItemIds(ids);
    // Koma di-encode, jadi ia tidak pernah menjadi pemisah.
    expect(encoded).not.toContain(',');
    expect(encoded.split('~')).toHaveLength(2);
    expect(decodeItemIds(encoded)).toEqual(ids);
    // Kalau koma menjadi pemisah, senarai akan pecah kepada tiga.
    expect(ids.join(',').split(',')).toHaveLength(3);
  });

  it('senarai kosong bermula daripada null', () => {
    expect(decodeItemIds(null)).toEqual([]);
    expect(decodeItemIds('')).toEqual([]);
    expect(encodeItemIds([])).toBe('');
  });

  it('slug kanonik menukar aksara bukan alfanumerik', () => {
    expect(slugifyItem("Athena's Shield")).toBe('athena-s-shield');
    expect(slugifyItem('Berserker’s Fury')).toBe('berserker-s-fury');
    expect(slugifyItem('War Axe')).toBe('war-axe');
  });
});

// ------------------------------------------------------------------ katalog

describe('mergeItemCatalogue', () => {
  it('gabung arkib dengan stat dataset', () => {
    const warAxe = CATALOGUE.find((entry) => entry.id === 'war-axe');
    expect(warAxe?.bonus).toContain('+35 Physical Attack');
    expect(warAxe?.passive).toContain('Fighting Spirit');
    expect(warAxe?.category).toBe('T2 Attack');
    expect(warAxe?.price).toBe(1560);
    expect(warAxe?.buckets).toEqual(['attack']);
  });

  it('item tanpa dataset kekal dengan data arkib', () => {
    const leather = CATALOGUE.find((entry) => entry.id === 'leather-jerkin');
    expect(leather?.bonus).toBeNull();
    expect(leather?.price).toBe(220);
  });
});

// ------------------------------------------------------------------ halaman

const { PAGE_ARCHIVE, PAGE_DATASET, PAGE_HEROES, PAGE_REFERENCE } = vi.hoisted(() => ({
  PAGE_ARCHIVE: [
    {
      item: 'Azure Blade',
      category: 'T2 Magic',
      price_gold: 600,
      build_path: 'Magic Necklace, Magic Necklace (+360 combine fee)',
      unique_passives: '',
      image: 'archive/img/items/azure-blade.png',
    },
    {
      item: 'Tome of Evil',
      category: 'T3 Magic',
      price_gold: 950,
      build_path: 'Mystic Container, Chaos Staff (+280 combine fee)',
      unique_passives: '',
      image: 'archive/img/items/tome-of-evil.png',
    },
    {
      item: 'War Axe',
      category: 'T2 Attack',
      price_gold: 1560,
      build_path: 'Legion Sword, Dagger (+400 combine fee)',
      unique_passives: '',
      image: 'archive/img/items/war-axe.png',
    },
    {
      item: 'Blade of Despair',
      category: 'T3 Attack',
      price_gold: 3010,
      build_path: 'Legion Sword, Legion Sword (+1190 combine fee)',
      unique_passives: '',
      image: 'archive/img/items/blade-of-despair.png',
    },
  ],
  PAGE_DATASET: [
    {
      id: 'azure-blade',
      name: 'Azure Blade',
      category: 'Magic',
      price: 600,
      bonus: '+15 Magic Attack, +35% Cooldown Reduction',
      passive: null,
      icon_url: null,
      summary: null,
    },
    {
      id: 'tome-of-evil',
      name: 'Tome of Evil',
      category: 'Magic',
      price: 950,
      bonus: '+60 Magic Attack, +20% Cooldown Reduction',
      passive: null,
      icon_url: null,
      summary: null,
    },
    {
      id: 'war-axe',
      name: 'War Axe',
      category: 'Attack',
      price: 1560,
      bonus: '+35 Physical Attack, +400 HP',
      passive: 'Fighting Spirit: Attacks grants 12 extra Physical Attack per second',
      icon_url: null,
      summary: null,
    },
    {
      id: 'blade-of-despair',
      name: 'Blade of Despair',
      category: 'Attack',
      price: 3010,
      bonus: '+60 Physical Attack',
      passive: 'Fighting Spirit: Attacks grants 12 extra Physical Attack per second',
      icon_url: null,
      summary: null,
    },
  ],
  PAGE_HEROES: [
    {
      id: 'alucard',
      name: 'Alucard',
      title: 'The Bloodwolf',
      roles: ['Fighter'],
      lanes: ['Exp'],
      damage_type: 'Physical',
      attack_type: 'Melee',
      resource: 'Mana',
      portrait_url: null,
      icon_url: null,
      release_year: 2017,
      difficulty: 2,
      price: 0,
      win_rate: 52,
      pick_rate: 5,
      ban_rate: 3,
      tier: 'A',
      tier_score: 1,
      rank_scope: 'all',
      rates_by_rank: null,
      speciality: [],
      ratings: {
        offense: 8,
        durability: 7,
        ability_effect: 8,
        ease: 2,
        resource: 5,
      },
    },
  ],
  PAGE_REFERENCE: {
    manifest: {
      generated_at: '2026-01-01',
      source: 'test',
      counts: {
        patches: 0,
        hero_changes: 0,
        item_changes: 0,
        heroes: 0,
        items: 0,
        reference_tables: 2,
        documents: 0,
        systems: 0,
        images: 0,
      },
    },
    tables: [
      {
        id: 'battle_spells',
        label: 'Battle Spells',
        file: 'battle_spells.csv',
        columns: ['spell', 'cooldown_seconds', 'effect', 'source'],
        row_count: 1,
        rows: [
          {
            spell: 'Flicker',
            cooldown_seconds: '120',
            effect: 'blink + 5+1*Lv Def for 1s',
            source: 'test',
          },
        ],
      },
      {
        id: 'emblem_sets',
        label: 'Emblem Sets',
        file: 'emblem_sets.csv',
        columns: ['emblem_set', 'base_attributes', 'notes', 'source'],
        row_count: 1,
        rows: [
          {
            emblem_set: 'Assassin',
            base_attributes: '+500 HP, +10 Hybrid Def',
            notes: '',
            source: 'test',
          },
        ],
      },
    ],
  },
}));

vi.mock('../src/data/AlmanacContext', () => ({
  useAlmanac: () => ({
    status: 'ready',
    error: null,
    fromCache: false,
    heroes: PAGE_HEROES,
    manifest: null,
    deltas: null,
    snapshots: [],
    archive: { core: { items: PAGE_ARCHIVE } },
    archiveStatus: 'ready',
    archiveError: null,
    apiMeta: null,
    patchNotes: null,
    patchNotesStatus: 'ready',
    tournaments: null,
    tournamentsStatus: 'ready',
    reload: () => {},
    reloadArchive: () => {},
  }),
}));

vi.mock('../src/data/dataset', () => ({
  datasetApi: {
    items: async () => ({ items: PAGE_DATASET }),
  },
}));

vi.mock('../src/data/archive', () => ({
  archiveApi: {
    reference: async () => PAGE_REFERENCE,
  },
}));

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/builder');
});

describe('BuilderPage', () => {
  it('tunjuk amaran had CDR dan nilai yang sudah dilimit', async () => {
    window.history.replaceState({}, '', '/builder?items=azure-blade~tome-of-evil');
    const { BuilderPage } = await import('../src/pages/BuilderPage');
    render(createElement(BuilderPage));

    await waitFor(() => {
      expect(screen.getAllByText(/CDR capped 40%/).length).toBeGreaterThan(0);
    });
    // Nilai yang dipapar ialah 40%, bukan 55%.
    expect(screen.getByText('40%')).toBeTruthy();
    expect(screen.getByText(/jumlah CDR build ini 55%/)).toBeTruthy();
  });

  it('tunjuk amaran passive unik yang dikongsi', async () => {
    window.history.replaceState({}, '', '/builder?items=war-axe~blade-of-despair');
    const { BuilderPage } = await import('../src/pages/BuilderPage');
    render(createElement(BuilderPage));

    await waitFor(() => {
      expect(screen.getByText(/dikongsi oleh 2 item/)).toBeTruthy();
    });
    expect(screen.getByText(/War Axe, Blade of Despair/)).toBeTruthy();
  });

  it('klik item dalam katalog mengisi slot dan menulis ke URL', async () => {
    const { BuilderPage } = await import('../src/pages/BuilderPage');
    render(createElement(BuilderPage));

    await waitFor(() => {
      expect(screen.getAllByText('War Axe').length).toBeGreaterThan(0);
    });

    const buttons = screen.getAllByRole('button', { name: /War Axe/ });
    buttons[0]?.click();

    await waitFor(() => {
      expect(window.location.search).toContain('items=war-axe');
    });
    expect(screen.getAllByText('War Axe').length).toBeGreaterThan(1);
  });
});
