/**
 * Pages Function - kad Open Graph "/builder".
 *
 *   GET /builder/og?hero=<slug>&items=a~b~c   ->  image/png 1200x630
 *
 * Nama item dan harga diambil daripada arkib statik (`/archive/core.json`),
 * jadi kad kekal tepat walaupun Worker tidak dijangkau.
 */
import { CACHE_TTL, OG_CACHE_CONTROL, cachedFetch } from '../../_shared/cache';
import { buildBuilderOgSvg } from '../../_shared/og-extra';
import { renderOgPng } from '../../_shared/og-render';
import { canonicalSlug, splitList } from '../../_shared/slug';

const FONT_PATH = '/og/DejaVuSans-Bold.ttf';

interface ArchiveCore {
  items?: { item: string; price_gold?: number }[];
}

export const onRequest: PagesFunction = async ({ request }) => {
  const url = new URL(request.url);
  const origin = url.origin;
  const params = url.searchParams;

  const heroSlug = canonicalSlug(params.get('hero') ?? '');
  const itemSlugs = splitList(params.get('items')).map(canonicalSlug);

  let heroName = heroSlug
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
  const itemNames: string[] = [];
  let totalGold: number | null = null;

  try {
    const archiveResponse = await cachedFetch(
      new Request(`${origin}/archive/core.json`),
      `${origin}/archive/core.json`,
      CACHE_TTL.archive
    );
    if (archiveResponse?.ok) {
      const core = (await archiveResponse.json()) as ArchiveCore;
      const bySlug = new Map<string, { name: string; price: number }>();
      for (const item of core.items ?? []) {
        bySlug.set(canonicalSlug(item.item), {
          name: item.item,
          price: Number(item.price_gold ?? 0),
        });
      }
      if (heroSlug) {
        const hero = bySlug.get(heroSlug);
        if (hero) heroName = hero.name;
      }
      let sum = 0;
      let found = 0;
      for (const slug of itemSlugs.slice(0, 6)) {
        const item = bySlug.get(slug);
        if (item) {
          itemNames.push(item.name);
          sum += item.price;
          found += 1;
        }
      }
      if (found > 0) totalGold = sum;
    }
  } catch {
    // Arkib tidak wajib - kad tetap dilukis dengan nama dari URL.
  }

  try {
    const fontResponse = await cachedFetch(
      new Request(`${origin}${FONT_PATH}`),
      `${origin}${FONT_PATH}`,
      CACHE_TTL.font
    );
    if (!fontResponse) throw new Error('font tidak ditemui');
    const fontBytes = new Uint8Array(await fontResponse.arrayBuffer());

    const png = await renderOgPng(
      buildBuilderOgSvg({
        heroName,
        itemNames,
        totalGold,
        sourceUrl: `${origin}/builder`,
      }),
      fontBytes
    );

    return new Response(png, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': OG_CACHE_CONTROL,
        'Content-Length': String(png.byteLength),
      },
    });
  } catch {
    return new Response('OG unavailable', {
      status: 503,
      headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' },
    });
  }
};
