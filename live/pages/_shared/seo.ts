/**
 * Meta tag Open Graph / Twitter untuk suntikan server-side.
 *
 * PENTING: parameter `url` mesti absolut HTTPS. Crawler sosial
 * (WhatsApp, Telegram, Discord, X, Facebook) tidak menyelesaikan URL relatif -
 * `og:image="/heroes/x/og"` akan diabaikan oleh mereka, jadi kad tidak
 * pernah dipapar. Semua tag yang dibina di sini mesti absolut.
 *
 * Modul ini tulen (tiada fetch, tiada I/O) supaya boleh diuji terus.
 */

/** Saiz kad OG - mesti sepadan dengan kad PNG sebenar. */
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

/** Asalan mutlak - dipaksa HTTPS. */
export const SITE_ORIGIN = 'https://mlbb-almanac.pages.dev';

export interface SeoMeta {
  title: string;
  description: string;
  /** URL absolut ke kad PNG. */
  imageUrl: string;
  /** URL absolut halaman ini. */
  pageUrl: string;
}

export interface SeoOptions {
  /** Asalan laman - mesti HTTPS. */
  origin?: string;
}

/** Buang aksara XML supaya tag tidak pecah. */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Normalkan asal: tanpa garis miring hujung, dan HTTP dinaik ke HTTPS.
 *
 * Crawler sosial memerlukan HTTPS; URL `http://` akan ditolak oleh
 * Facebook dan WhatsApp. Hos tempatan dikecualikan supaya ujian
 * tempatan tidak rosak.
 */
export function normalizeOrigin(origin: string | undefined): string {
  const raw = (origin ?? SITE_ORIGIN).trim();
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return SITE_ORIGIN;
  }

  const isLocal =
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.hostname === '::1';
  if (url.protocol === 'http:' && !isLocal) {
    url.protocol = 'https:';
  }

  return url.origin;
}

/**
 * Tukar slug hero kepada nama yang boleh dibaca: "chang-e" -> "Chang E".
 *
 * Ini anggaran untuk kad - nama sebenar datang dari Worker semasa kad PNG
 * dilukis. Yang penting di sini ialah tajuk meta tidak kosong.
 */
export function titleFromSlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Bina meta untuk satu laluan.
 *
 * Kembalikan `null` untuk laluan yang tidak perlu suntikan (aset statik,
 * endpoint API, dll) - middleware akan biarkan respons asal.
 */
export function buildSeoForPath(
  url: URL,
  options: SeoOptions = {}
): SeoMeta | null {
  const origin = normalizeOrigin(options.origin ?? url.origin);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const segments = path.split('/').filter(Boolean);

  let title: string;
  let description: string;
  let imagePath: string;

  if (segments[0] === 'heroes' && segments[1]) {
    const name = titleFromSlug(decodeURIComponent(segments[1]));
    title = `${name} — win rate, tier & patch history | MLBB Almanac`;
    description = truncate(
      `${name}: win rate, pick rate, ban rate, tier, sejarah imbangan dan patch vs meta.`,
      160
    );
    imagePath = `/heroes/${segments[1]}/og`;
  } else if (segments[0] === 'draft') {
    title = 'Draft Pick Simulator 5v5 | MLBB Almanac';
    description = truncate(
      'Draf 5v5: 5 pick + 5 ban setiap pasukan, empat fasa, amaran komposisi dan cadangan counter. Pautan ini ialah draf.',
      160
    );
    imagePath = '/draft/og';
  } else if (segments[0] === 'builder') {
    title = 'Build Calculator 6 Slot | MLBB Almanac';
    description = truncate(
      'Kalkulator build 6 slot: jumlah kos emas, bonus stat, cap cooldown reduction 40% dan amaran passive unik bertindan.',
      160
    );
    imagePath = '/builder/og';
  } else if (segments[0] === 'compare') {
    const a = url.searchParams.get('a');
    const b = url.searchParams.get('b');
    const hero = url.searchParams.get('hero');
    if (a && b) {
      const left = titleFromSlug(a);
      const right = titleFromSlug(b);
      title = `${left} vs ${right} | MLBB Almanac`;
      description = truncate(
        `${left} berbanding ${right}: win rate, pick rate, ban rate, tier, peranan, lane dan hubungan counter.`,
        160
      );
    } else if (hero) {
      const name = titleFromSlug(hero);
      title = `${name} — patch time-machine | MLBB Almanac`;
      description = truncate(
        `Sejarah imbangan ${name} antara dua versi patch: buff, nerf dan adjust dengan nilai lama dan baharu.`,
        160
      );
    } else {
      title = 'Compare heroes & patches | MLBB Almanac';
      description = truncate(
        'Banding dua hero secara langsung, atau lihat bagaimana imbangan satu hero berubah antara dua versi patch.',
        160
      );
    }
    imagePath = '/compare/og';
  } else if (segments.length === 0) {
    title = 'MLBB Almanac — win rate, tier list & patch history';
    description = truncate(
      'Meta live Mobile Legends: Bang Bang - win rate, pick rate, ban rate, tier list, movers, dan 87 versi patch sejak 2016.',
      160
    );
    imagePath = '/og/site';
  } else {
    // Laluan lain (patch detail, items, data, ...) - guna kad umum.
    title = 'MLBB Almanac — win rate, tier list & patch history';
    description = truncate(
      'Meta live Mobile Legends: Bang Bang berserta sejarah patch lengkap sejak 2016.',
      160
    );
    imagePath = '/og/site';
  }

  return {
    title,
    description,
    imageUrl: `${origin}${imagePath}`,
    pageUrl: `${origin}${path}`,
  };
}

/**
 * Bina blok `<meta>` untuk disuntik ke dalam `<head>`.
 *
 * Semua URL absolut. `og:image:type` dan dimensi wajib supaya
 * WhatsApp/Telegram tahu ia PNG 1200x630 dan tidak perlu meneka.
 */
export function buildMetaTags(seo: SeoMeta): string {
  const tags: [string, string][] = [
    ['property', 'og:title'],
    ['property', 'og:description'],
    ['property', 'og:type'],
    ['property', 'og:url'],
    ['property', 'og:image'],
    ['property', 'og:image:type'],
    ['property', 'og:image:width'],
    ['property', 'og:image:height'],
    ['property', 'og:image:alt'],
    ['property', 'og:site_name'],
    ['name', 'twitter:card'],
    ['name', 'twitter:title'],
    ['name', 'twitter:description'],
    ['name', 'twitter:image'],
    ['name', 'twitter:image:alt'],
  ];

  const values: Record<string, string> = {
    'og:title': seo.title,
    'og:description': seo.description,
    'og:type': 'website',
    'og:url': seo.pageUrl,
    'og:image': seo.imageUrl,
    'og:image:type': 'image/png',
    'og:image:width': String(OG_IMAGE_WIDTH),
    'og:image:height': String(OG_IMAGE_HEIGHT),
    'og:image:alt': seo.title,
    'og:site_name': 'MLBB Almanac',
    'twitter:card': 'summary_large_image',
    'twitter:title': seo.title,
    'twitter:description': seo.description,
    'twitter:image': seo.imageUrl,
    'twitter:image:alt': seo.title,
  };

  return tags
    .map(
      ([attr, key]) =>
        `<meta ${attr}="${key}" content="${escapeXml(values[key] ?? '')}" />`
    )
    .join('');
}

/**
 * Laluan yang menerima meta tag khusus laluan.
 *
 * Disalin sebagai fungsi tulen supaya boleh diuji tanpa Pages runtime -
 * dan supaya logik yang sama digunakan oleh middleware.
 */
export function isSeoRoute(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const segments = clean.split('/').filter(Boolean);

  if (segments.length === 0) return true;
  if (segments[0] === 'heroes') {
    // `/heroes/<slug>` ya; `/heroes/<slug>/og` tidak - itu kad PNG.
    return segments.length === 2;
  }
  return (
    segments.length === 1 &&
    ['draft', 'builder', 'compare'].includes(segments[0] ?? '')
  );
}
