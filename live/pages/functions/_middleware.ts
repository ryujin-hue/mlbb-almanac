/**
 * Pages middleware - suntik meta tag Open Graph / Twitter.
 *
 * SPA Membina `index.html` yang sama untuk setiap laluan, jadi crawler
 * sosial akan melihat tajuk yang sama sahaja ("MLBB Almanac") untuk
 * /heroes/alucard, /draft dan /compare. Middleware ini Menyuntik tag
 * mengikut laluan SEBELUM HTML dihantar, jadi setiap perkongsian mendapat
 * kad dan tajuk yang betul.
 *
 * Kenapa server-side? Crawler sosial tidak menjalankan JavaScript. Tag yang
 * disuntik oleh React selepas muat tidak pernah dibaca.
 *
 * Nota penting: `og:image` mesti URL ABSOLUT HTTPS. Crawler tidak
 * menyelesaikan URL relatif, jadi `og:image="/heroes/x/og"` akan diabaikan.
 */
import { buildMetaTags, buildSeoForPath, isSeoRoute } from '../_shared/seo';

/**
 * Buang header yang tidak lagi sah selepas badan HTML ditulis semula.
 *
 * `Content-Encoding` dan `Content-Length` terikat pada badan asal;
 * `ETag` pula tidak lagi london dengan kandungan yang sama.
 */
function headersForRewrittenBody(source: Headers): Headers {
  const headers = new Headers(source);
  headers.delete('Content-Encoding');
  headers.delete('Content-Length');
  headers.delete('ETag');
  return headers;
}

export const onRequest: PagesFunction = async (context) => {
  const { request } = context;
  const url = new URL(request.url);

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return context.next();
  }

  // Aset statik, API, audio, dan kad PNG OG sendiri tidak boleh disentuh.
  if (!isSeoRoute(url.pathname)) {
    return context.next();
  }

  const seo = buildSeoForPath(url, { origin: url.origin });
  if (!seo) return context.next();

  const response = await context.next();

  const contentType = response.headers.get('Content-Type') ?? '';
  if (!contentType.includes('text/html')) {
    return response;
  }

  // Tag statik dalam index.html ditanda `data-seo-static` supaya boleh
  // dibuang tepat sasaran. Tag yang disuntik tidak carries penanda itu,
  // jadi ia tidak akan dibuang oleh penapis yang sama.
  const transformed = new HTMLRewriter()
    .on('meta[data-seo-static]', {
      element(element) {
        element.remove();
      },
    })
    .on('head', {
      element(element) {
        // `onEndTag` supaya semua meta statik sudah dibuang dahulu.
        // `EndTag` hanya ada `before()`/`after()` - `before()` pada end tag
        // meletakkan kandungan tepat sebelum `</head>`, iaitu kedudukan
        // yang sama dengan append.
        element.onEndTag((end) => {
          end.before(buildMetaTags(seo), { html: true });
        });
      },
    })
    .transform(response);

  return new Response(transformed.body, {
    status: response.status,
    statusText: response.statusText,
    headers: headersForRewrittenBody(response.headers),
  });
};
