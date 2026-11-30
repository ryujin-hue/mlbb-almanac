/**
 * Logik Build & Loadout Calculator (/builder).
 *
 * Semua fungsi di sini tulen - tiada React, tiada network, tiada DOM -
 * supaya ia boleh diuji tanpa browser. Halaman (`BuilderPage`) pula yang
 * memuat data, menggabungkan katalog, dan menulis keadaan ke URL.
 *
 * Data datang dari dua sumber yang perlu digabung:
 *
 *   - Arkib (`archive.core.items`) - 104 rekod item: kategori bertingkat
 *     ("T3 Attack/Magic"), harga gold, laluan build, dan passive unik.
 *   - Dataset (`dataset/items.json`) - stat bonus ("+35 Physical Attack, ..."),
 *     passive penuh, dan ikon.
 *
 * Kedua-duanya summon item yang sama, jadi ia digabung mengikut slug
 * kanonik nama item.
 */

// ------------------------------------------------------------------ bucket

/** Lima bucket kategori yang digunakan oleh penapis UI. */
export type BuildBucket = 'attack' | 'magic' | 'defense' | 'movement' | 'junglingRoaming';

/** Urutan kanonik bucket - supaya senarai sentiasa stabil. */
export const BUILD_BUCKETS: readonly BuildBucket[] = [
  'attack',
  'magic',
  'defense',
  'movement',
  'junglingRoaming',
];

/** Label Bahasa Indonesia untuk setiap bucket. */
export const BUCKET_LABEL: Record<BuildBucket, string> = {
  attack: 'Attack',
  magic: 'Magic',
  defense: 'Defense',
  movement: 'Movement',
  junglingRoaming: 'Jungling/Roaming',
};

/** Petakan token kategori (selepas prefix tahap dibuang) kepada bucket. */
const TOKEN_BUCKET: Record<string, BuildBucket> = {
  attack: 'attack',
  atk: 'attack',
  magic: 'magic',
  mage: 'magic',
  defense: 'defense',
  defence: 'defense',
  def: 'defense',
  movement: 'movement',
  move: 'movement',
  jungling: 'junglingRoaming',
  jungle: 'junglingRoaming',
  roaming: 'junglingRoaming',
  roam: 'junglingRoaming',
};

/**
 * Kategori arkib ("T3 Attack/Magic") kepada satu atau lebih bucket.
 *
 * Prefix tahap (T1/T2/T3) dibuang dahulu, kemudian kategori dipecahkan
 * kepada token. Satu item boleh masuk beberapa bucket - "T3 Attack/Magic"
 * ialah attack DAN magic.
 */
export function itemCategoryBuckets(category: string | null | undefined): BuildBucket[] {
  const text = (category ?? '').toLowerCase().trim();
  if (!text) return [];

  const withoutTier = text.replace(/^t[0-9]+\s*/, '');
  const tokens = withoutTier.split(/[^a-z]+/).filter(Boolean);

  const found = new Set<BuildBucket>();
  for (const token of tokens) {
    const bucket = TOKEN_BUCKET[token];
    if (bucket) found.add(bucket);
  }

  return BUILD_BUCKETS.filter((bucket) => found.has(bucket));
}

// -------------------------------------------------------------------- stat

/** Semua stat yang dikira dalam ringkasan build. */
export type BuildStatKey =
  | 'hp'
  | 'mana'
  | 'physicalAttack'
  | 'magicAttack'
  | 'adaptiveAttack'
  | 'physicalDefense'
  | 'magicDefense'
  | 'hybridDefense'
  | 'attackSpeed'
  | 'movementSpeed'
  | 'cooldownReduction'
  | 'hpRegen'
  | 'manaRegen'
  | 'lifesteal'
  | 'spellVamp'
  | 'physicalPenetration'
  | 'magicPenetration'
  | 'critChance'
  | 'critDamage';

/** Stat yang dipapar sebagai peratus. */
export const PERCENT_STATS: ReadonlySet<BuildStatKey> = new Set<BuildStatKey>([
  'attackSpeed',
  'movementSpeed',
  'cooldownReduction',
  'lifesteal',
  'spellVamp',
  'critChance',
  'critDamage',
]);

/** Label stat untuk UI. */
export const STAT_LABEL: Record<BuildStatKey, string> = {
  hp: 'HP',
  mana: 'Mana',
  physicalAttack: 'Physical Attack',
  magicAttack: 'Magic Attack',
  adaptiveAttack: 'Adaptive Attack',
  physicalDefense: 'Physical Defense',
  magicDefense: 'Magic Defense',
  hybridDefense: 'Hybrid Defense',
  attackSpeed: 'Attack Speed',
  movementSpeed: 'Movement Speed',
  cooldownReduction: 'Cooldown Reduction',
  hpRegen: 'HP Regen',
  manaRegen: 'Mana Regen',
  lifesteal: 'Lifesteal',
  spellVamp: 'Spell Vamp',
  physicalPenetration: 'Physical Penetration',
  magicPenetration: 'Magic Penetration',
  critChance: 'Crit Chance',
  critDamage: 'Crit Damage',
};

/**
 * Stat yang sentiasa dipapar, walaupun nilainya sifar - supaya pemain
 * nampak apa yang TIDAK diberi oleh build ini.
 */
export const CORE_STAT_ORDER: readonly BuildStatKey[] = [
  'hp',
  'physicalAttack',
  'magicAttack',
  'adaptiveAttack',
  'physicalDefense',
  'magicDefense',
  'hybridDefense',
  'attackSpeed',
  'movementSpeed',
  'cooldownReduction',
  'hpRegen',
  'lifesteal',
];

/** Stat tambahan - hanya dipapar bila ada nilainya. */
export const EXTRA_STAT_ORDER: readonly BuildStatKey[] = [
  'mana',
  'manaRegen',
  'spellVamp',
  'physicalPenetration',
  'magicPenetration',
  'critChance',
  'critDamage',
];

/** Semua kunci stat, dalam satu senarai. */
export const BUILD_STAT_ORDER: readonly BuildStatKey[] = [
  ...CORE_STAT_ORDER,
  ...EXTRA_STAT_ORDER,
];

/** Alias label stat kepada kunci - label yang dijumpai dalam data sebenar. */
const STAT_ALIASES: Record<string, BuildStatKey> = {
  hp: 'hp',
  health: 'hp',
  'max hp': 'hp',
  mana: 'mana',
  mp: 'mana',
  'physical attack': 'physicalAttack',
  'phys attack': 'physicalAttack',
  'physical atk': 'physicalAttack',
  'magic attack': 'magicAttack',
  'magic atk': 'magicAttack',
  'magic power': 'magicAttack',
  'mag power': 'magicAttack',
  'adaptive attack': 'adaptiveAttack',
  'physical defense': 'physicalDefense',
  'phys def': 'physicalDefense',
  'physical def': 'physicalDefense',
  'magic defense': 'magicDefense',
  'magic def': 'magicDefense',
  'hybrid defense': 'hybridDefense',
  'hybrid def': 'hybridDefense',
  'attack speed': 'attackSpeed',
  'movement speed': 'movementSpeed',
  ms: 'movementSpeed',
  'cooldown reduction': 'cooldownReduction',
  cdr: 'cooldownReduction',
  'hp regen': 'hpRegen',
  'hp regeneration': 'hpRegen',
  'health regen': 'hpRegen',
  'mana regen': 'manaRegen',
  'mana regeneration': 'manaRegen',
  lifesteal: 'lifesteal',
  'hybrid lifesteal': 'lifesteal',
  'magic lifesteal': 'lifesteal',
  'spell vamp': 'spellVamp',
  'physical penetration': 'physicalPenetration',
  'physical pen': 'physicalPenetration',
  'phys pen': 'physicalPenetration',
  'magic penetration': 'magicPenetration',
  'magic pen': 'magicPenetration',
  'crit chance': 'critChance',
  'crit damage': 'critDamage',
};

/** Stat kosong - asas untuk setiap kiraan. */
export const ZERO_STATS: BuildStats = {
  hp: 0,
  mana: 0,
  physicalAttack: 0,
  magicAttack: 0,
  adaptiveAttack: 0,
  physicalDefense: 0,
  magicDefense: 0,
  hybridDefense: 0,
  attackSpeed: 0,
  movementSpeed: 0,
  cooldownReduction: 0,
  hpRegen: 0,
  manaRegen: 0,
  lifesteal: 0,
  spellVamp: 0,
  physicalPenetration: 0,
  magicPenetration: 0,
  critChance: 0,
  critDamage: 0,
};

/** Jumlah stat untuk satu build. */
export type BuildStats = Record<BuildStatKey, number>;

/** Normalkan label stat: huruf kecil, ruang tunggal, tanpa tanda baca hujung. */
function normalizeLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/[.,/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse bonus stat daripada teks seperti
 * "+35 Physical Attack, +400 HP, +10% Cooldown Reduction".
 *
 * Teks yang tidak dikenali diabaikan - data mentah mengandungi frasa
 * bebas ("+5 Mana Regen", "+25% Crit Chance") yang bukan stat build.
 */
export function parseBonus(text: string | null | undefined): BuildStats {
  const stats: BuildStats = { ...ZERO_STATS };
  if (!text) return stats;

  for (const part of text.split(',')) {
    const match = /^\s*([+-]?\d+(?:\.\d+)?)\s*%?\s*(.+?)\s*$/.exec(part);
    if (!match) continue;

    const value = Number(match[1]);
    if (!Number.isFinite(value)) continue;

    const key = STAT_ALIASES[normalizeLabel(match[2] ?? '')];
    if (!key) continue;

    stats[key] += value;
  }

  return stats;
}

/** Had Cooldown Reduction dalam permainan - 40%. */
export const CDR_CAP = 40;

/**
 * Hadkan CDR pada 40% (had rasmi dalam permainan).
 * Nilai negatif diklip kepada 0.
 */
export function capCooldownReduction(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), CDR_CAP);
}

// ------------------------------------------------------------------ passive

/**
 * Nama passive unik - teks sebelum tanda titik bertindih pertama.
 *
 * "Fighting Spirit: Attacks grants 12 extra Physical Attack per second"
 * -> "Fighting Spirit".
 *
 * Tanpa titik bertindih tiada nama yang boleh diperbandingkan, jadi
 * hasilnya null (item itu diabaikan semasa semakan pertindihan).
 */
export function uniquePassiveName(passive: string | null | undefined): string | null {
  if (!passive) return null;
  const text = passive.trim();
  if (!text) return null;

  const index = text.indexOf(':');
  if (index === -1) return null;

  const name = text.slice(0, index).trim();
  return name.length > 0 ? name : null;
}

/** Kunci perbandingan nama passive - huruf kecil, ruang tunggal. */
function passiveKey(name: string): string {
  return name.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Satu kumpulan item yang berkongsi passive unik yang sama. */
export interface PassiveOverlap {
  /** Nama passive (seperti ditulis item pertama). */
  passive: string;
  /** Nama item yang menggunakan passive tersebut. */
  items: string[];
}

/**
 * Cari passive unik yang sama muncul pada dua item atau lebih.
 *
 * Dalam kebanyakan kes hanya satu item boleh membawa passive itu -
 * jadi build yang membawa dua item dengan passive sama hilang satu
 * Kuasanya. Item tanpa passive (`null`) diabaikan.
 */
export function findPassiveOverlaps(items: readonly BuildItem[]): PassiveOverlap[] {
  const groups = new Map<string, { name: string; items: string[] }>();

  for (const item of items) {
    const name = uniquePassiveName(item.passive);
    if (!name) continue;

    const key = passiveKey(name);
    const group = groups.get(key);
    if (group) group.items.push(item.name);
    else groups.set(key, { name, items: [item.name] });
  }

  const overlaps: PassiveOverlap[] = [];
  for (const group of groups.values()) {
    if (group.items.length >= 2) overlaps.push({ passive: group.name, items: group.items });
  }

  return overlaps.sort(
    (a, b) => b.items.length - a.items.length || a.passive.localeCompare(b.passive)
  );
}

// --------------------------------------------------------------------- item

/** Satu komponen dalam laluan build item. */
export interface BuildComponent {
  /** Nama komponen seperti ditulis dalam arkib. */
  name: string;
  /** Slug kanonik nama komponen. */
  slug: string;
  /** Harga penuh komponen (termasuk komponennya sendiri + combine fee). */
  price: number;
  /** Bilangan salinan yang diperlukan oleh item ini. */
  copies: number;
}

/** Satu item yang boleh dimasukkan ke dalam build. */
export interface BuildItem {
  /** Slug kanonik - inilah yang ditulis dalam URL. */
  id: string;
  name: string;
  /** Kategori asal (dengan prefix tahap, contoh "T3 Attack"). */
  category: string;
  /** Harga penuh item (termasuk komponen + combine fee). */
  price: number;
  /** Teks bonus stat, atau null. */
  bonus: string | null;
  /** Passive unik (nama + penjelasan), atau null. */
  passive: string | null;
  /** Laluan build mentah daripada arkib. */
  buildPath: string | null;
  /** Komponen yang diperlukan item ini. */
  components: BuildComponent[];
  /** Fee combine untuk item ini (gold). */
  combineFee: number;
}

/** Set emblem - stat asasnya disumbang bersama bonus item. */
export interface BuildEmblem {
  name: string;
  slug: string;
  /** Teks stat asas, contoh "+500 HP, +10 Hybrid Def, +4 HP Regen". */
  attributes: string;
}

// --------------------------------------------------------------- gold / path

/** Hasil parse laluan build. */
export interface BuildPathInfo {
  /** Nama komponen yang diperlukan. */
  components: string[];
  /** Fee combine dalam gold. */
  combineFee: number;
}

/** Tukar teks nombor ("1,190") kepada nombor. */
function toNumber(text: string): number {
  const value = Number(text.replace(/[,\s]/g, ''));
  return Number.isFinite(value) ? value : 0;
}

/**
 * Parse laluan build arkib.
 *
 * "Dreadnaught Armor, Ares Belt (+740 combine fee)"
 *   -> components ["Dreadnaught Armor", "Ares Belt"], combineFee 740
 *
 * "Base component (shop)" bermaksud item itu sendiri adalah komponen
 * asas, jadi ia menjadi senarai komponennya sendiri.
 */
export function parseBuildPath(
  buildPath: string | null | undefined,
  itemName: string
): BuildPathInfo {
  const text = (buildPath ?? '').trim();
  if (!text) return { components: [itemName], combineFee: 0 };
  if (/^base component/i.test(text)) return { components: [itemName], combineFee: 0 };

  const feeMatch = /\(\s*\+\s*([\d.,]+)\s*combine fee\s*\)/i.exec(text);
  const combineFee = feeMatch ? toNumber(feeMatch[1] ?? '') : 0;

  const cleaned = text.replace(/\([^)]*\)/g, ' ');
  const components = cleaned
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  return { components: components.length > 0 ? components : [itemName], combineFee };
}

// ------------------------------------------------------------------- katalog

/** Rekod item arkib (subset yang diperlukan oleh builder). */
export interface ArchiveItemLike {
  item: string;
  category: string;
  price_gold: number;
  build_path: string;
  unique_passives: string;
  image: string | null;
}

/** Rekod item dataset (subset yang diperlukan oleh builder). */
export interface DatasetItemLike {
  id: string;
  name: string;
  category: string;
  price: number | null;
  bonus: string | null;
  passive: string | null;
  icon_url: string | null;
  summary?: string | null;
}

/** Item katalog - build item + tambahan untuk UI. */
export interface CatalogueItem extends BuildItem {
  /** Ikon item (gambar arkib diutamakan). */
  image: string | null;
  /** Ringkasan pendek daripada dataset. */
  summary: string | null;
  /** Bucket kategori untuk penapis. */
  buckets: BuildBucket[];
  /** Adakah item ini mempunyai stat bonus dan passive? */
  hasStats: boolean;
}

/**
 * Gabungkan katalog arkib dengan statistik dataset.
 *
 * Base senarai ialah 104 rekod arkib; setiap rekod diperkaya dengan
 * bonus/passive dataset apabila slugnya sama. Harga arkib diutamakan
 * kerana ia konsisten dengan model "harga = komponen + combine fee".
 */
export function mergeItemCatalogue(
  archiveItems: readonly ArchiveItemLike[],
  datasetItems: readonly DatasetItemLike[]
): CatalogueItem[] {
  const datasetBySlug = new Map<string, DatasetItemLike>();
  for (const item of datasetItems) {
    const slug = slugifyItem(item.name);
    if (!datasetBySlug.has(slug)) datasetBySlug.set(slug, item);
  }

  // Harga komponen: arkib dahulu (konsisten dengan harga item).
  const archivePriceBySlug = new Map<string, number>();
  for (const item of archiveItems) {
    const slug = slugifyItem(item.item);
    const price = item.price_gold > 0 ? item.price_gold : datasetPrice(datasetBySlug.get(slug));
    archivePriceBySlug.set(slug, price);
  }

  const merged: CatalogueItem[] = archiveItems.map((item) => {
    const slug = slugifyItem(item.item);
    const dataset = datasetBySlug.get(slug);
    const path = parseBuildPath(item.build_path, item.item);

    // Kumpul komponen (gandaan dalam satu item dikekalkan - "2x Magic Necklace").
    const counts = new Map<string, number>();
    for (const name of path.components) {
      const key = slugifyItem(name);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    const components: BuildComponent[] = [...counts.entries()].map(([key, copies]) => {
      const name =
        path.components.find((candidate) => slugifyItem(candidate) === key) ?? key;
      return {
        name,
        slug: key,
        price: archivePriceBySlug.get(key) ?? 0,
        copies,
      };
    });

    const passive = dataset?.passive ?? (item.unique_passives.trim() ? item.unique_passives : null);
    const price =
      item.price_gold > 0 ? item.price_gold : datasetPrice(dataset ?? undefined);

    return {
      id: slug,
      name: item.item,
      category: item.category,
      price,
      bonus: dataset?.bonus ?? null,
      passive,
      buildPath: item.build_path,
      components,
      combineFee: path.combineFee,
      image: item.image ?? dataset?.icon_url ?? null,
      summary: dataset?.summary ?? null,
      buckets: itemCategoryBuckets(item.category),
      hasStats: Boolean(dataset?.bonus ?? dataset?.passive),
    };
  });

  return merged.sort((a, b) => a.name.localeCompare(b.name));
}

/** Harga dataset (0 bila tiada - sesetengah equipment tidak dijual). */
function datasetPrice(item: DatasetItemLike | undefined): number {
  if (!item) return 0;
  const price = item.price;
  return typeof price === 'number' && Number.isFinite(price) && price > 0 ? price : 0;
}

// ------------------------------------------------------------------ ringkasan

/** Penggunaan satu komponen dalam build. */
export interface BuildComponentUsage {
  name: string;
  slug: string;
  /** Harga satu salinan. */
  price: number;
  /** Bilangan salinan yang diperlukan (maksimum antara item). */
  copies: number;
  /** Nama item yang menggunakan komponen ini. */
  usedBy: string[];
}

/** Ringkasan penuh satu build. */
export interface BuildSummary {
  /**
   * Jumlah harga item - inilah yang dibayar di kedai.
   *
   * Setiap item dibeli sebagai satu unit, dan harga item sudah termasuk
   * komponen serta combine fee-nya, jadi tiada apa-apa perlu ditambah.
   */
  totalGold: number;
  /** Gold komponen unik (selepas penduaan antara item). */
  componentGold: number;
  /** Jumlah fee combine. */
  combineGold: number;
  /**
   * Kos komponen unik + combine fee.
   *
   * Lebih kecil daripada `totalGold` apabila dua item berkongsi
   * komponen - komponen itu hanya dikira sekali dalam senarai unik.
   */
  uniqueGold: number;
  /** Komponen yang digunakan dalam build. */
  components: BuildComponentUsage[];
  /** Komponen yang dikongsi oleh dua item atau lebih. */
  sharedComponents: BuildComponentUsage[];
  /** Stat dijumlah (CDR sudah dilimit). */
  stats: BuildStats;
  /** CDR sebelum had 40%. */
  cooldownReductionRaw: number;
  /** CDR selepas had 40%. */
  cooldownReduction: number;
  /** Adakah had CDR disentuh. */
  cooldownReductionCapped: boolean;
  /** Passive unik yang dikongsi antara item. */
  passiveOverlaps: PassiveOverlap[];
}

/**
 * Jumlah stat item + emblem.
 *
 * CDR TIDAK dilimit di sini - limit dilakukan dalam `buildSummary`
 * supaya nilai mentah (sebenar) kekal untuk pemaparan amaran.
 */
export function sumStats(
  items: readonly BuildItem[],
  emblem: BuildEmblem | null
): BuildStats {
  const stats: BuildStats = { ...ZERO_STATS };

  for (const item of items) {
    const parsed = parseBonus(item.bonus);
    for (const key of BUILD_STAT_ORDER) stats[key] += parsed[key];
  }

  if (emblem) {
    const parsed = parseBonus(emblem.attributes);
    for (const key of BUILD_STAT_ORDER) stats[key] += parsed[key];
  }

  return stats;
}

/**
 * Kumpul komponen unik dalam build.
 *
 * Komponen yang sama pada dua item dikira SATU KALI sahaja (bilangan
 * salinan diambil yang terbesar antara item) - jadi kos sebenar tidak
 * berganda apabila dua item berkongsi komponen, contohnya dua item yang
 * sama-sama guna "Legion Sword".
 */
function collectComponents(items: readonly BuildItem[]): BuildComponentUsage[] {
  const map = new Map<string, BuildComponentUsage>();

  for (const item of items) {
    for (const component of item.components) {
      const existing = map.get(component.slug);
      if (existing) {
        existing.copies = Math.max(existing.copies, component.copies);
        existing.usedBy.push(item.name);
      } else {
        map.set(component.slug, {
          name: component.name,
          slug: component.slug,
          price: component.price,
          copies: component.copies,
          usedBy: [item.name],
        });
      }
    }
  }

  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Ringkasan penuh build: gold, stat, had CDR, dan passive bertindih.
 *
 * Gold:
 *   - `totalGold` - jumlah harga item seperti dipapar di kedai. Inilah
 *     jumlah yang dibayar, kerana setiap item dibeli sebagai satu unit.
 *   - `uniqueGold` - komponen unik + combine fee. Lebih kecil daripada
 *     `totalGold` apabila dua item berkongsi komponen.
 */
export function buildSummary(
  items: readonly BuildItem[],
  emblem: BuildEmblem | null
): BuildSummary {
  const stats = sumStats(items, emblem);
  const cooldownReductionRaw = stats.cooldownReduction;
  const cooldownReduction = capCooldownReduction(cooldownReductionRaw);

  const components = collectComponents(items);
  const componentGold = components.reduce(
    (total, component) => total + component.price * component.copies,
    0
  );
  const combineGold = items.reduce((total, item) => total + item.combineFee, 0);

  // Harga kedai: setiap item dibeli sebagai satu unit, jadi jumlah harga
  // item itulah yang dibayar. Harga item sudah mengandungi komponen dan
  // combine fee, jadi komponen tidak perlu ditambah sekali lagi.
  const totalGold = items.reduce((total, item) => total + item.price, 0);

  return {
    totalGold,
    componentGold,
    combineGold,
    uniqueGold: componentGold + combineGold,
    components,
    sharedComponents: components.filter((component) => component.usedBy.length > 1),
    stats: { ...stats, cooldownReduction },
    cooldownReductionRaw,
    cooldownReduction,
    cooldownReductionCapped: cooldownReductionRaw > CDR_CAP,
    passiveOverlaps: findPassiveOverlaps(items),
  };
}

// ----------------------------------------------------------------------- URL

/**
 * Pemisah senarai item dalam query string.
 *
 * `~` dan bukan `,`: `URLSearchParams` decode koma, dan nama item /
 * bonus mengandungi koma - satu koma akan memecahkan senarai kepada dua.
 */
export const ITEM_SEPARATOR = '~';

/** Tulis senarai id item sebagai satu nilai query string. */
export function encodeItemIds(ids: readonly string[]): string {
  return ids
    .filter((id) => id.trim().length > 0)
    .map((id) => encodeURIComponent(id.trim()))
    .join(ITEM_SEPARATOR);
}

/**
 * Baca senarai id item daripada query string.
 *
 * `~` dipecahkan dahulu, baru setiap entri di-decode - supaya nama
 * yang mengandungi koma kekal sebagai satu id.
 */
export function decodeItemIds(value: string | null | undefined): string[] {
  if (!value) return [];
  return value
    .split(ITEM_SEPARATOR)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      try {
        return decodeURIComponent(entry);
      } catch {
        return entry;
      }
    });
}

/**
 * Slug kanonik nama item - huruf kecil, semua aksara bukan alfanumerik
 * ditukar kepada tanda hubung. ("Berserker's Fury" -> "berserker-s-fury").
 *
 * Slug inilah yang ditulis dalam URL, jadi ia mesti kekal stabil
 * walaupun ada tanda hubung dalam nama asal.
 */
export function slugifyItem(name: string | null | undefined): string {
  return (name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
