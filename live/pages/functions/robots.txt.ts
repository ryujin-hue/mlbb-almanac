/**
 * Pages Function - robots.txt.
 *
 * Allow semua (kandungan semuanya awam dan boleh dibaca), tetapi tolak
 * laluan yang tidak menambah nilai untuk crawlers: endpoint API dan
 * aset statik yang besar.
 */
const SITEMAP = 'https://mlbb-almanac.pages.dev/sitemap.xml';

export const onRequest: PagesFunction = async () => {
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /audio/',
    '',
    `Sitemap: ${SITEMAP}`,
    '',
  ].join('\n');

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
