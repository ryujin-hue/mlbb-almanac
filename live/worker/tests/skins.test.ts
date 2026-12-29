import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addSkinSurvey,
  deleteSkinSurvey,
  fetchSkinsAndEvents,
  normalizeSkinsResponse,
  readSkinSurveys,
  validateSkinSurveyInput,
} from '../src/lib/skins.ts';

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
    async delete(key: string) {
      store.delete(key);
    },
  } as unknown as KVNamespace;
}

test('normalizeSkinsResponse menormalkan skin & acara MLBBDex dan menapis host imej asing', () => {
  const payload = normalizeSkinsResponse(
    {
      data: [
        {
          id: '101210',
          hero: 'bruno',
          name: 'The Purifier',
          release: '2026-11',
          rarity: 'Exquisite',
          series: 'Collector',
          image: 'https://mlbbdex.com/visuels/heros/bruno/the-purifier.webp',
        },
        {
          id: 'bad-img',
          hero: 'miya',
          name: 'Test Skin',
          image: 'https://evil.example.com/x.png',
        },
      ],
      source: { license: 'CC BY-SA' },
    },
    {
      data: [
        {
          name: 'StarLight skin: Frostblade Duelist (Suyou)',
          kind: 'starlight',
          hero: 'suyou',
          skin: 'Frostblade Duelist',
          start: '2026-12-01T00:00:00.000Z',
          end: '2026-12-31T23:59:59.999Z',
          image: 'https://mlbbdex.com/visuels/heros/suyou/frost.webp',
          link: 'https://mlbbdex.com/en/events/2026-12',
        },
      ],
    }
  );
  assert.equal(payload.available, true);
  assert.equal(payload.skin_count, 2);
  assert.equal(payload.event_count, 1);
  assert.equal(payload.skins[0]?.image, 'https://mlbbdex.com/visuels/heros/bruno/the-purifier.webp');
  assert.equal(payload.skins[1]?.image, null);
});

test('fetchSkinsAndEvents tidak ranap apabila satu endpoint gagal', async () => {
  const stubFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('/skins')) {
      return new Response(
        JSON.stringify({ data: [{ id: '1', hero: 'gusion', name: 'Dimension Walker' }] }),
        { status: 200 }
      );
    }
    return new Response('server error', { status: 500 });
  };
  const payload = await fetchSkinsAndEvents({ fetchImpl: stubFetch });
  assert.equal(payload.available, true);
  assert.equal(payload.skin_count, 1);
  assert.equal(payload.event_count, 0);
});

test('validateSkinSurveyInput menolak URL javascript: dan menerima entri sah', () => {
  const bad = validateSkinSurveyInput({
    hero: 'Hilda',
    title: 'Epic Skin Survey',
    source_url: 'javascript:alert(1)',
  });
  assert.equal(bad.ok, false);

  const ok = validateSkinSurveyInput({
    hero: 'Hilda',
    title: 'Hilda Zenith Concept Poll',
    tier: 'Zenith',
    themes: 'Solar Valkyrie, Cyber Guardian, Astral Warden',
    status: 'active',
    survey_date: '2026-12-28',
    source_url: 'https://www.instagram.com/mobilelegendsgame/',
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.entry.hero_slug, 'hilda');
    assert.deepEqual(ok.entry.themes, ['Solar Valkyrie', 'Cyber Guardian', 'Astral Warden']);
  }
});

test('CRUD manual Skin Survey dalam KV berfungsi', async () => {
  const kv = makeKv();
  const res = validateSkinSurveyInput({
    hero: 'Cici',
    title: 'Cici Summer Skin Survey',
    tier: 'Epic',
    themes: ['Beach Pop', 'Neon Roller'],
  });
  assert.equal(res.ok, true);
  if (!res.ok) return;

  await addSkinSurvey(kv, res.entry);
  const list = await readSkinSurveys(kv);
  assert.equal(list.count, 1);
  assert.equal(list.surveys[0]?.hero, 'Cici');

  const del = await deleteSkinSurvey(kv, res.entry.id);
  assert.equal(del.deleted, true);
  assert.equal(del.payload.count, 0);
});
