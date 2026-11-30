/**
 * Pages Function - kad Open Graph "/compare".
 *
 *   GET /compare/og?a=fanny&b=ling   ->  image/png 1200x630
 *
 * Tier dan win rate datang daripada Worker (data live); nama diambil dari
 * slug apabila Worker tidak dijangkau, jadi kad tidak pernah kosong.
 */
import { CACHE_TTL, OG_CACHE_CONTROL, cachedFetch } from '../../_shared/cache';
import { buildCompareOgSvg, type OgCompareSide } from '../../_shared/og-extra';
import { renderOgPng } from '../../_shared/og-render';
import { DEFAULT_WORKER_ORIGIN } from '../../_shared/proxy';

const FONT_PATH = '/og/DejaVuSans-Bold.ttf';

interface OgEnv {
  WORKER_ORIGIN?: string;
}

interface HeroApiResponse {
  hero?: {
    name?: string;
    stats?: {
      tier?: string | null;
      win_rate?: number | null;
    } | null;
  };
}

function titleFromSlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export const onRequest: PagesFunction<OgEnv> = async ({ request, env }) => {
  const url = new URL(request.url);
  const origin = url.origin;
  const workerOrigin = (env.WORKER_ORIGIN || DEFAULT_WORKER_ORIGIN).replace(/\/+$/, '');

  const leftSlug = (url.searchParams.get('a') ?? '').trim();
  const rightSlug = (url.searchParams.get('b') ?? '').trim();

  const load = async (slug: string): Promise<OgCompareSide> => {
    const fallback: OgCompareSide = {
      name: titleFromSlug(slug),
      tier: null,
      winRate: null,
    };
    if (!slug) return { name: '—', tier: null, winRate: null };
    try {
      const response = await cachedFetch(
        new Request(`${workerOrigin}/api/hero?id=${encodeURIComponent(slug)}`),
        `${workerOrigin}/api/hero?id=${encodeURIComponent(slug)}`,
        CACHE_TTL.hero
      );
      if (!response?.ok) return fallback;
      const payload = (await response.json()) as HeroApiResponse;
      const hero = payload.hero;
      if (!hero?.name) return fallback;
      return {
        name: hero.name,
        tier: hero.stats?.tier ?? null,
        winRate: hero.stats?.win_rate ?? null,
      };
    } catch {
      return fallback;
    }
  };

  const [left, right] = await Promise.all([load(leftSlug), load(rightSlug)]);

  try {
    const fontResponse = await cachedFetch(
      new Request(`${origin}${FONT_PATH}`),
      `${origin}${FONT_PATH}`,
      CACHE_TTL.font
    );
    if (!fontResponse) throw new Error('font tidak ditemui');
    const fontBytes = new Uint8Array(await fontResponse.arrayBuffer());

    const png = await renderOgPng(
      buildCompareOgSvg({ left, right, sourceUrl: `${origin}/compare` }),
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
