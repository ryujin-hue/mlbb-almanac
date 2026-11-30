/**
 * Pages Function - kad Open Graph ringkasan draf.
 *
 *   GET /draft/og?bp=..&rp=..&bb=..&rb=..   ->  image/png 1200x630
 *
 * Senarai pick dan ban datang terus daripada query string, jadi kad ini
 * tidak memerlukan panggilan Worker - pantas dan deterministik.
 *
 * Query string memang sama dengan yang digunakan oleh aplikasi web, jadi
 * pautan draf yang boleh dikongsi terus menghasilkan kad yang tepat.
 */
import { CACHE_TTL, OG_CACHE_CONTROL, cachedFetch } from '../../_shared/cache';
import { buildDraftOgSvg, parseDraftList } from '../../_shared/og-draft';
import { renderOgPng } from '../../_shared/og-render';

/** Font - diletakkan dalam aset statik laman supaya tiada CDN luar. */
const FONT_PATH = '/og/DejaVuSans-Bold.ttf';

export const onRequest: PagesFunction = async ({ request }) => {
  const url = new URL(request.url);
  const origin = url.origin;

  const params = url.searchParams;
  const card = {
    bluePicks: parseDraftList(params.get('bp')),
    redPicks: parseDraftList(params.get('rp')),
    blueBans: parseDraftList(params.get('bb')),
    redBans: parseDraftList(params.get('rb')),
    sourceUrl: `${origin}/draft`,
  };

  try {
    const fontResponse = await cachedFetch(
      new Request(`${origin}${FONT_PATH}`),
      `${origin}${FONT_PATH}`,
      CACHE_TTL.font
    );
    if (!fontResponse) throw new Error('font tidak ditemui');
    const fontBytes = new Uint8Array(await fontResponse.arrayBuffer());

    const png = await renderOgPng(buildDraftOgSvg(card), fontBytes);

    return new Response(png, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': OG_CACHE_CONTROL,
        'Content-Length': String(png.byteLength),
      },
    });
  } catch {
    // Kad lalai tetap PNG - ralat tidak boleh bocor sebagai HTML.
    try {
      const fontResponse = await fetch(new Request(`${origin}${FONT_PATH}`));
      const fontBytes = new Uint8Array(await fontResponse.arrayBuffer());
      const png = await renderOgPng(buildDraftOgSvg(card), fontBytes);
      return new Response(png, {
        status: 200,
        headers: {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=600',
        },
      });
    } catch {
      return new Response('OG unavailable', {
        status: 503,
        headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' },
      });
    }
  }
};
