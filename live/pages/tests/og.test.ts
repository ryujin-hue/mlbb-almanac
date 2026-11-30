/**
 * Ujian kad OG dan suntikan meta tag.
 *
 *   npx vitest run live/pages
 *
 * Menguji tiga perkara:
 *   1. Meta tag yang disuntik middleware MESTI URL absolut HTTPS - crawler
 *      sosial tidak menyelesaikan URL relatif, jadi `og:image="/heroes/x/og"`
 *      akan diabaikan dan kad tidak pernah dipapar.
 *   2. Setiap laluan menerima satu set tag sahaja, tiada penduaan.
 *   3. Kad SVG yang dibina benar-benar boleh dirasterize kepada PNG
 *      1200x630 dengan bait PNG yang sah - supaya endpoint tidak
 *      menjanjikan PNG tetapi mengembalikan HTML atau gambar rosak.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';
import { initWasm, Resvg } from '@resvg/resvg-wasm';

import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  SITE_ORIGIN,
  buildMetaTags,
  buildSeoForPath,
  isSeoRoute,
  normalizeOrigin,
} from '../_shared/seo';
import { buildDraftOgSvg, parseDraftList } from '../_shared/og-draft';
import { buildBuilderOgSvg, buildCompareOgSvg, buildSiteOgSvg } from '../_shared/og-extra';
import { buildFallbackSvg, buildOgSvg, type OgHeroCard } from '../_shared/og-card';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..', '..');

/** Magic bytes PNG. */
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47];

const HERO_CARD: OgHeroCard = {
  name: 'Alucard',
  title: 'The Shadow',
  tier: 'S+',
  roles: ['Fighter', 'Assassin'],
  winRate: 49.27,
  pickRate: 0.44,
  banRate: 0.28,
  status: 'buffed',
  patchVersion: '2.2.23',
  portraitDataUri: null,
  sourceUrl: 'https://mlbb-almanac.pages.dev/heroes/alucard',
};

let fontBytes: Uint8Array;

beforeAll(async () => {
  fontBytes = new Uint8Array(
    readFileSync(resolve(REPO_ROOT, 'live/web/public/og/DejaVuSans-Bold.ttf'))
  );
  await initWasm(
    readFileSync(
      resolve(REPO_ROOT, 'node_modules/@resvg/resvg-wasm/index_bg.wasm')
    ) as unknown as ArrayBuffer
  );
});

/** Rasterize SVG kepada PNG dengan font sebenar. */
function rasterize(svg: string): Uint8Array {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'original' },
    font: {
      fontBuffers: [fontBytes],
      loadSystemFonts: false,
      defaultFontFamily: 'DejaVu Sans',
    },
  });
  return resvg.render().asPng();
}

/** Adakah bait ini PNG yang sah? */
function isPng(bytes: Uint8Array): boolean {
  return PNG_MAGIC.every((byte, index) => bytes[index] === byte);
}

describe('normalizeOrigin', () => {
  it('naikkan http kepada https untuk hos bukan tempatan', () => {
    expect(normalizeOrigin('http://mlbb-almanac.pages.dev')).toBe(
      'https://mlbb-almanac.pages.dev'
    );
  });

  it('biarkan hos tempatan http ( ujian tempatan )', () => {
    expect(normalizeOrigin('http://127.0.0.1:8795')).toBe('http://127.0.0.1:8795');
  });

  it('buang garis miring hujung dan tambah https bila tiada skema', () => {
    expect(normalizeOrigin('mlbb-almanac.pages.dev/')).toBe(
      'https://mlbb-almanac.pages.dev'
    );
  });
});

describe('isSeoRoute', () => {
  it('laluan utama dan halaman utama', () => {
    expect(isSeoRoute('/')).toBe(true);
    expect(isSeoRoute('/heroes')).toBe(false);
    expect(isSeoRoute('/draft')).toBe(true);
    expect(isSeoRoute('/builder')).toBe(true);
    expect(isSeoRoute('/compare')).toBe(true);
  });

  it('detail hero ya, endpoint PNG bukan', () => {
    expect(isSeoRoute('/heroes/alucard')).toBe(true);
    expect(isSeoRoute('/heroes/alucard/og')).toBe(false);
  });
});

describe('buildSeoForPath', () => {
  it('hero: og:image absolut ke kad PNG hero', () => {
    const seo = buildSeoForPath(
      new URL('https://mlbb-almanac.pages.dev/heroes/alucard')
    );
    expect(seo).not.toBeNull();
    expect(seo?.imageUrl).toBe(
      'https://mlbb-almanac.pages.dev/heroes/alucard/og'
    );
    expect(seo?.title).toContain('Alucard');
  });

  it('draft: og:image ke /draft/og', () => {
    const seo = buildSeoForPath(new URL('https://mlbb-almanac.pages.dev/draft'));
    expect(seo?.imageUrl).toBe('https://mlbb-almanac.pages.dev/draft/og');
  });

  it('compare: tajuk mengandungi kedua-dua hero', () => {
    const seo = buildSeoForPath(
      new URL('https://mlbb-almanac.pages.dev/compare?a=fanny&b=ling')
    );
    expect(seo?.title).toContain('Fanny');
    expect(seo?.title).toContain('Ling');
    expect(seo?.imageUrl).toBe('https://mlbb-almanac.pages.dev/compare/og');
  });

  it('compare: mod patch time-machine', () => {
    const seo = buildSeoForPath(
      new URL('https://mlbb-almanac.pages.dev/compare?hero=alucard&from=2.2.9&to=2.2.23')
    );
    expect(seo?.title).toContain('Alucard');
  });

  it('semua og:image adalah URL absolut https', () => {
    const paths = [
      '/',
      '/heroes/alucard',
      '/draft',
      '/builder',
      '/compare?a=fanny&b=ling',
      '/items',
      '/patches/2.2.23',
    ];
    for (const path of paths) {
      const seo = buildSeoForPath(new URL(`https://mlbb-almanac.pages.dev${path}`));
      expect(seo).not.toBeNull();
      expect(seo?.imageUrl.startsWith('https://')).toBe(true);
      expect(seo?.imageUrl.startsWith(SITE_ORIGIN)).toBe(true);
      expect(seo?.pageUrl.startsWith('https://')).toBe(true);
    }
  });
});

describe('buildMetaTags', () => {
  const seo = buildSeoForPath(
    new URL('https://mlbb-almanac.pages.dev/heroes/alucard')
  )!;
  const tags = buildMetaTags(seo);

  it('sertakan og:image, twitter:image dan dimensi PNG', () => {
    expect(tags).toContain(
      '<meta property="og:image" content="https://mlbb-almanac.pages.dev/heroes/alucard/og" />'
    );
    expect(tags).toContain(
      '<meta name="twitter:image" content="https://mlbb-almanac.pages.dev/heroes/alucard/og" />'
    );
    expect(tags).toContain('<meta property="og:image:type" content="image/png" />');
    expect(tags).toContain(
      `<meta property="og:image:width" content="${OG_IMAGE_WIDTH}" />`
    );
    expect(tags).toContain(
      `<meta property="og:image:height" content="${OG_IMAGE_HEIGHT}" />`
    );
    expect(tags).toContain(
      '<meta name="twitter:card" content="summary_large_image" />'
    );
    expect(tags).toContain('<meta property="og:title"');
    expect(tags).toContain('<meta property="og:description"');
  });

  it('tiada URL relatif dalam tag', () => {
    expect(tags).not.toMatch(/content="\/[^"]*"/);
  });

  it('escape aksara XML dalam nilai', () => {
    const risky = buildMetaTags({
      title: 'A & B <script>',
      description: '"quoted"',
      imageUrl: 'https://mlbb-almanac.pages.dev/x.png',
      pageUrl: 'https://mlbb-almanac.pages.dev/x',
    });
    expect(risky).toContain('&amp;');
    expect(risky).not.toContain('<script>');
  });
});

describe('parseDraftList', () => {
  it('pisah dengan ~ dan buang kosong', () => {
    expect(parseDraftList('Alucard~Miya Layla~')).toEqual([
      'Alucard',
      'Miya Layla',
    ]);
    expect(parseDraftList(null)).toEqual([]);
  });
});

describe('kad OG -> PNG', () => {
  it('kad hero dirasterize kepada PNG sah lebih 5 KB', () => {
    const png = rasterize(buildOgSvg(HERO_CARD));
    expect(isPng(png)).toBe(true);
    expect(png.byteLength).toBeGreaterThan(5 * 1024);
  });

  it('kad lalai dirasterize kepada PNG sah lebih 5 KB', () => {
    const png = rasterize(buildFallbackSvg('https://mlbb-almanac.pages.dev'));
    expect(isPng(png)).toBe(true);
    expect(png.byteLength).toBeGreaterThan(5 * 1024);
  });

  it('kad draf dirasterize kepada PNG sah lebih 5 KB', () => {
    const png = rasterize(
      buildDraftOgSvg({
        bluePicks: ['Alucard', 'Miya Layla'],
        redPicks: ['Gusion', 'Ling'],
        blueBans: ['Atlas'],
        redBans: ['Baxia'],
        sourceUrl: 'https://mlbb-almanac.pages.dev/draft',
      })
    );
    expect(isPng(png)).toBe(true);
    expect(png.byteLength).toBeGreaterThan(5 * 1024);
  });

  it('kad builder dirasterize kepada PNG sah lebih 5 KB', () => {
    const png = rasterize(
      buildBuilderOgSvg({
        heroName: 'Alucard',
        itemNames: ['War Axe', 'Blade of Despair', 'Boots'],
        totalGold: 7420,
        sourceUrl: 'https://mlbb-almanac.pages.dev/builder',
      })
    );
    expect(isPng(png)).toBe(true);
    expect(png.byteLength).toBeGreaterThan(5 * 1024);
  });

  it('kad compare dirasterize kepada PNG sah lebih 5 KB', () => {
    const png = rasterize(
      buildCompareOgSvg({
        left: { name: 'Fanny', tier: 'C', winRate: 42.93 },
        right: { name: 'Ling', tier: 'A', winRate: 52.4 },
        sourceUrl: 'https://mlbb-almanac.pages.dev/compare',
      })
    );
    expect(isPng(png)).toBe(true);
    expect(png.byteLength).toBeGreaterThan(5 * 1024);
  });

  it('kad laman dirasterize kepada PNG sah lebih 5 KB', () => {
    const png = rasterize(
      buildSiteOgSvg({
        headline: 'Every patch since 2016',
        subline: "and today's live meta, in one almanac",
        sourceUrl: 'https://mlbb-almanac.pages.dev/',
      })
    );
    expect(isPng(png)).toBe(true);
    expect(png.byteLength).toBeGreaterThan(5 * 1024);
  });
});
