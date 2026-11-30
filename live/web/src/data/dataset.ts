/**
 * Dataset statik yang dikompil daripada mirror MLBBDex.
 *
 * Fail dalam `live/web/public/dataset/` ialah JSON yang sudah diproses -
 * berasingan daripada bundle JS supaya tab yang tidak memerlukannya tidak
 * memuat data. Setiap satu hanya dimuat bila halaman yang memerlukannya memintanya.
 *
 * Yang paling penting untuk `/builder` ialah `items.json`: ia membawa
 * bonus stat dan passive setiap item, yang tiada dalam arkib `items_master.csv`
 * (arkib hanya ada kategori, harga dan laluan build).
 */
import { fetchJson } from './client';

export interface DatasetItem {
  id: string;
  name: string;
  summary: string | null;
  category: string;
  price: number;
  /** Bonus stat dalam bentuk teks: "+35 Physical Attack, +400 HP, ...". */
  bonus: string | null;
  /** Passive unik (nama + penjelasan), atau null. */
  passive: string | null;
  active: string | null;
  recipe: string[];
  best_for: string | null;
  icon_url: string | null;
}

export interface DatasetItemsPayload {
  items: DatasetItem[];
}

export interface DatasetHero {
  id: string;
  name: string;
  title?: string | null;
  roles: string[];
  lanes: string[];
  speciality?: string[];
  difficulty?: number | null;
  price?: number | null;
  resource?: string | null;
  portrait?: string | null;
  icon?: string | null;
  counters?: { from: string; to: string; strength: number }[];
  recommended_items?: string[];
  recommended_emblem?: string | null;
  recommended_spells?: string[];
  base_stats?: Record<string, number>;
}

export interface DatasetHeroesPayload {
  heroes: DatasetHero[];
}

export interface DatasetCounter {
  from: string;
  to: string;
  strength: number;
}

export interface DatasetCountersPayload {
  counters: DatasetCounter[];
}

const BASE = '/dataset';

export const datasetApi = {
  items: () =>
    fetchJson<DatasetItemsPayload>(`${BASE}/items.json`, { cacheKey: 'dataset:items' }),
  heroes: () =>
    fetchJson<DatasetHeroesPayload>(`${BASE}/heroes.json`, { cacheKey: 'dataset:heroes' }),
  counters: () =>
    fetchJson<DatasetCountersPayload>(`${BASE}/counters.json`, {
      cacheKey: 'dataset:counters',
    }),
} as const;
