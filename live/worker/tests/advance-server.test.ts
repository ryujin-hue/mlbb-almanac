import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ADVANCE_SERVER_KEY,
  detectAdvanceCategory,
  isAdvanceServerStale,
  isBlockedPayloadText,
  parseAdvancePatchNotes,
  readAdvanceServer,
  readOfficialAdvanceFallback,
  writeAdvanceServer,
} from '../src/lib/advance-server.ts';
import {
  applyOfficialRankOverlay,
  parseOfficialRankPayload,
} from '../src/lib/fetch-rank-portal.ts';
import { PATCH_NOTES_KEY } from '../src/lib/patch-notes.ts';
import { computeDatasetHash } from '../src/lib/store.ts';
import { nextCronUtcIso } from '../src/lib/time.ts';
import type { DatasetPayload } from '../src/types';

function makeKv() {
  const store = new Map<string, string>();
  return {
    async get(key: string, type?: string) {
      const val = store.get(key);
      if (val === undefined) return null;
      return type === 'json' ? JSON.parse(val) : val;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
  } as unknown as KVNamespace;
}

const SAMPLE_ADVANCE_POST = `
Patch Notes 2.2.40 Adv. Server
Dec 28, 2026

I. Hero Adjustments

### **Alucard** (↑)
- Passive damage bonus increased from 1.5x to 1.65x.
- Ultimate cooldown reduced from 40s to 34s.

### **Fanny** (↓)
- Energy cost of Steel Cable increased from 17 to 19.
- Base HP decreased from 2526 to 2450.

### **Argus** (Revamped)
- Reworked Ultimate immortality timing and skill indicator.

### **Kale** [NEW]
- New Hero added for Advance Server testing.

II. Equipment Adjustments

### **War Axe** (~)
- Physical Attack adjusted from 35 to 30, Spell Vamp increased to 12%.

III. Events
Free Heroes rotation updated.
`;

test('parseAdvancePatchNotes extracts version, date, categories, and separates heroes/items', () => {
  const result = parseAdvancePatchNotes(SAMPLE_ADVANCE_POST, {
    title: 'Patch Notes 2.2.40 Adv. Server',
    postUrl: 'https://mlbbhub.com/patch-notes/advanced/2.2.40',
  });

  assert.equal(result.available, true);
  assert.equal(result.experimental, true);
  assert.equal(result.patch_version, '2.2.40');
  assert.equal(result.date, '2026-12-28');
  assert.equal(result.is_manual, false);

  const bySlug = new Map(result.changes.map((c) => [c.slug, c]));
  assert.equal(bySlug.get('alucard')?.category, 'BUFF');
  assert.equal(bySlug.get('alucard')?.kind, 'hero');
  assert.equal(bySlug.get('alucard')?.details.length, 2);

  assert.equal(bySlug.get('fanny')?.category, 'NERF');
  assert.equal(bySlug.get('argus')?.category, 'REVAMP');
  assert.equal(bySlug.get('kale')?.category, 'NEW');
  assert.equal(bySlug.get('war-axe')?.kind, 'item');
  assert.equal(bySlug.get('war-axe')?.category, 'ADJUST');
  assert.equal(bySlug.has('free-heroes'), false);
});

test('detectAdvanceCategory handles explicit tags and keyword fallback', () => {
  assert.equal(detectAdvanceCategory('Ling (↑)'), 'BUFF');
  assert.equal(detectAdvanceCategory('Nolan [NERF]'), 'NERF');
  assert.equal(detectAdvanceCategory('Sun (Revamped)'), 'REVAMP');
  assert.equal(detectAdvanceCategory('Suyou [NEW]'), 'NEW');
  assert.equal(detectAdvanceCategory('Damage increased from 100 to 120'), 'BUFF');
  assert.equal(detectAdvanceCategory('HP reduced from 2600 to 2400'), 'NERF');
  assert.equal(detectAdvanceCategory('Damage increased and HP reduced'), 'ADJUST');
});

test('isAdvanceServerStale preserves manual input for 24h', () => {
  const recentManual = {
    available: true,
    experimental: true as const,
    source: 'Manual Input (Admin)',
    source_url: '',
    source_type: 'manual_admin' as const,
    data_status: 'manual' as const,
    fetched_at: new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString(),
    patch_version: '2.2.40',
    date: '2026-12-28',
    title: 'Manual',
    post_url: null,
    is_manual: true,
    count: 1,
    changes: [],
    recent_posts: [],
  };
  assert.equal(isAdvanceServerStale(recentManual), false);
  assert.equal(isAdvanceServerStale({ ...recentManual, is_manual: false }), true);
});

test('isBlockedPayloadText & writeAdvanceServer protect KV cache from block pages', async () => {
  assert.equal(isBlockedPayloadText('You have been blocked by network security'), true);
  assert.equal(isBlockedPayloadText('Patch Notes 2.2.44 Adv. Server'), false);

  const blocked = parseAdvancePatchNotes('<html><title>Just a moment...</title></html>', {
    title: 'Blocked',
  });
  assert.equal(blocked.available, false);
  assert.equal(blocked.last_error_code, 'blocked_content');

  const kv = makeKv();
  const valid = parseAdvancePatchNotes(SAMPLE_ADVANCE_POST, {
    title: 'Patch Notes 2.2.40 Adv. Server',
  });
  await writeAdvanceServer(kv, valid);
  await writeAdvanceServer(kv, blocked);

  const stored = await readAdvanceServer(kv);
  assert.ok(stored);
  assert.equal(stored.patch_version, '2.2.40');
});

test('readOfficialAdvanceFallback reads /patch-notes/advanced/ from cached MLBB Hub notes', async () => {
  const kv = makeKv();
  await kv.put(
    PATCH_NOTES_KEY,
    JSON.stringify({
      available: true,
      source: 'MLBB Hub (mlbbhub.com)',
      source_url: 'https://mlbbhub.com/patch-notes/',
      fetched_at: new Date().toISOString(),
      count: 1,
      articles: [
        {
          version: '2.2.44',
          title: 'MLBB Patch 2.2.44 (Advance Server)',
          url: 'https://mlbbhub.com/patch-notes/advanced/2.2.44',
          published_at: '2026-12-25',
          summary: 'Advance server update',
          image: null,
          blocks: [
            { kind: 'h', text: 'Hero Adjustments' },
            { kind: 'h', text: 'Baxia (↑)' },
            { kind: 'p', text: 'Skill 2 base damage increased from 120 to 140.' },
          ],
        },
      ],
    })
  );
  const fallback = await readOfficialAdvanceFallback(kv);
  assert.ok(fallback);
  assert.equal(fallback.source_type, 'mlbb_official_fallback');
  assert.equal(fallback.patch_version, '2.2.44');
  assert.equal(await kv.get(ADVANCE_SERVER_KEY), null);
});

test('parseOfficialRankPayload extracts JSON and __NEXT_DATA__ rates and converts decimals', () => {
  const jsonBody = JSON.stringify({
    data: {
      records: [
        { name: 'Fanny', main_hero_win_rate: 0.4412, main_hero_appearance_rate: 0.0145, main_hero_ban_rate: 0.352 },
        { name: 'Alucard', win_rate: 51.34, pick_rate: 1.82, ban_rate: 2.1 },
      ],
    },
  });
  const rates = parseOfficialRankPayload(jsonBody);
  assert.equal(rates.length, 2);
  const fanny = rates.find((r) => r.slug === 'fanny');
  assert.equal(fanny?.win_rate, 44.12);
  assert.equal(fanny?.pick_rate, 1.45);
  assert.equal(fanny?.ban_rate, 35.2);

  const html = `<html><script id="__NEXT_DATA__" type="application/json">${jsonBody}</script></html>`;
  assert.equal(parseOfficialRankPayload(html).length, 2);
});

test('applyOfficialRankOverlay updates hero stats and falls back cleanly on error', () => {
  const makeDataset = (): DatasetPayload =>
    ({
      manifest: {
        schema_version: '1.0.0',
        generated_at_utc: '2026-12-29T00:00:00.000Z',
        game_patch: '2.2.38a',
        counts: { heroes: 1, maps: 0, counter_edges: 0, items: 0, rated_heroes: 1 },
        rates_summary: {
          measured_at_utc: '2026-12-29T00:00:00.000Z',
          rated_heroes: 1,
          avg_win_rate: 50,
          avg_win_rate_by_role: {},
          most_banned: null,
          most_picked: null,
          highest_win_rate: null,
          lowest_win_rate: null,
        },
        sources: [],
        warnings: [],
      },
      heroes: {
        heroes: [
          {
            id: 'alucard',
            name: 'Alucard',
            stats: {
              tier: 'B',
              win_rate: 50,
              pick_rate: 1,
              ban_rate: 1,
              rank_scope: 'all',
              updated_at_utc: null,
              rates_by_rank: null,
            },
          },
        ],
      },
      counters: { edges: [], generated_at_utc: '2026-12-29T00:00:00.000Z' },
      items: { items: [] },
      maps: { maps: [] },
    }) as unknown as DatasetPayload;

  const dsOk = makeDataset();
  const applied = applyOfficialRankOverlay(dsOk, {
    ok: true,
    sourceUrl: 'https://www.mobilelegends.com/rank',
    fetchedAt: '2026-12-29T04:00:00.000Z',
    rates: [{ name: 'Alucard', slug: 'alucard', win_rate: 55.2, pick_rate: 2.3, ban_rate: 8.0 }],
  });
  assert.equal(applied.applied, true);
  assert.equal(applied.updated, 1);
  assert.equal(dsOk.heroes.heroes[0]?.stats?.win_rate, 55.2);
  assert.equal(dsOk.heroes.heroes[0]?.stats?.tier, 'S+');

  const dsFail = makeDataset();
  const fallback = applyOfficialRankOverlay(dsFail, {
    ok: false,
    sourceUrl: 'https://www.mobilelegends.com/rank',
    fetchedAt: '2026-12-29T04:00:00.000Z',
    rates: [],
    error: 'HTTP 403',
  });
  assert.equal(fallback.applied, false);
  assert.equal(dsFail.heroes.heroes[0]?.stats?.win_rate, 50);
  assert.equal(dsFail.manifest.warnings.length, 1);
});

test('computeDatasetHash ignores volatile timestamps and detects rate changes', async () => {
  const mk = (ts: string, wr: number) =>
    ({
      manifest: {
        schema_version: '1.0.0',
        generated_at_utc: ts,
        game_patch: '2.2.38a',
        counts: { heroes: 1, maps: 0, counter_edges: 0, items: 0, rated_heroes: 1 },
        sources: [],
        warnings: [],
      },
      heroes: {
        heroes: [
          {
            id: 'alucard',
            name: 'Alucard',
            stats: { tier: 'A', win_rate: wr, pick_rate: 1, ban_rate: 2, rank_scope: 'all', updated_at_utc: ts, rates_by_rank: null },
          },
        ],
      },
      counters: { edges: [], generated_at_utc: ts },
      items: { items: [] },
      maps: { maps: [] },
    }) as unknown as DatasetPayload;

  const h1 = await computeDatasetHash(mk('2026-12-29T00:00:00.000Z', 51.2));
  const h2 = await computeDatasetHash(mk('2026-12-29T04:00:00.000Z', 51.2));
  const h3 = await computeDatasetHash(mk('2026-12-29T04:00:00.000Z', 51.3));
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test('nextCronUtcIso aligns to 4-hour UTC boundaries', () => {
  const base = Date.parse('2026-12-29T05:15:00.000Z');
  assert.equal(nextCronUtcIso(4, base), '2026-12-29T08:00:00.000Z');
  const late = Date.parse('2026-12-29T22:30:00.000Z');
  assert.equal(nextCronUtcIso(4, late), '2026-12-30T00:00:00.000Z');
});
