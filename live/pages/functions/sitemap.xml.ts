/**
 * Pages Function - sitemap.xml.
 *
 * Dijana dari arkib supaya sentiasa terkini: 133 halaman hero dan 87
 * halaman patch akan ditambah secara automatik setiap kali arkib
 * dikemas kini, tanpa perlu langkah build manual.
 */
const ORIGIN = 'https://mlbb-almanac.pages.dev';

interface ArchiveCore {
  heroes?: { hero: string }[];
  patches?: { version: string; date?: string }[];
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Slug kanonik - sama seperti aplikasi web. */
function slug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function url(path: string, lastmod?: string | null, priority?: string): string {
  const parts = [`    <loc>${escapeXml(`${ORIGIN}${path}`)}</loc>`];
  if (lastmod) parts.push(`    <lastmod>${escapeXml(lastmod)}</lastmod>`);
  if (priority) parts.push(`    <priority>${priority}</priority>`);
  return `  <url>\n${parts.join('\n')}\n  </url>`;
}

export const onRequest: PagesFunction = async ({ request }) => {
  const origin = new URL(request.url).origin;
  const urls: string[] = [];

  // Halaman utama dan halaman tetap.
  const staticRoutes: [string, string][] = [
    ['/', '1.0'],
    ['/heroes', '0.9'],
    ['/meta', '0.9'],
    ['/movers', '0.8'],
    ['/patches', '0.8'],
    ['/patch-notes', '0.7'],
    ['/items', '0.8'],
    ['/draft', '0.8'],
    ['/builder', '0.8'],
    ['/compare', '0.8'],
    ['/data', '0.6'],
  ];
  for (const [path, priority] of staticRoutes) {
    urls.push(url(path, null, priority));
  }

  // Halaman hero dan patch daripada arkib.
  try {
    const response = await fetch(new Request(`${origin}/archive/core.json`));
    if (response.ok) {
      const core = (await response.json()) as ArchiveCore;
      for (const hero of core.heroes ?? []) {
        urls.push(url(`/heroes/${slug(hero.hero)}`, null, '0.7'));
      }
      for (const patch of core.patches ?? []) {
        const version = patch.version.replace(/\s+/g, '-');
        urls.push(url(`/patches/${version}`, patch.date ?? null, '0.6'));
      }
    }
  } catch {
    // Arkib tidak wajib - sitemap tetap berguna dengan laluan tetap.
  }

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`;

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
};
