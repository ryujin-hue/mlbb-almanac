/**
 * Pages Function - kad Open Graph umum laman.
 *
 *   GET /og/site   ->  image/png 1200x630
 *
 * Digunakan untuk laluan yang tiada kad khusus (contoh halaman utama dan
 * halaman data). Kad ini tidak bergantung pada data live, jadi ia kekal
 * stabil dan boleh di-cache lama.
 */
import { CACHE_TTL, OG_CACHE_CONTROL, cachedFetch } from '../../_shared/cache';
import { buildSiteOgSvg } from '../../_shared/og-extra';
import { renderOgPng } from '../../_shared/og-render';

const FONT_PATH = '/og/DejaVuSans-Bold.ttf';

export const onRequest: PagesFunction = async ({ request }) => {
  const url = new URL(request.url);
  const origin = url.origin;

  try {
    const fontResponse = await cachedFetch(
      new Request(`${origin}${FONT_PATH}`),
      `${origin}${FONT_PATH}`,
      CACHE_TTL.font
    );
    if (!fontResponse) throw new Error('font tidak ditemui');
    const fontBytes = new Uint8Array(await fontResponse.arrayBuffer());

    const png = await renderOgPng(
      buildSiteOgSvg({
        headline: 'Every patch since 2016',
        subline: "and today's live meta, in one almanac",
        sourceUrl: `${origin}/`,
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
