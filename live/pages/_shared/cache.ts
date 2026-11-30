/**
 * Cache helper untuk Pages Functions.
 *
 * Cache API Cloudflare hanya boleh menyimpan response 200, jadi ralat tidak
 * dikongsi - request seterusnya cuba lagi. Setiap sumber ada TTL sendiri:
 * portrait dan font jarang berubah, data hero berubah setiap hari.
 */

export const CACHE_TTL = {
  /** Data hero live - satu hari. */
  hero: 600,
  /** Arkib patch - satu jam. */
  archive: 3600,
  /** Portrait PNG - satu hari. */
  portrait: 86400,
  /** Font TTF - satu hari. */
  font: 86400,
} as const;

/**
 * Fetch dengan cache.
 *
 * Cache API Cloudflare hanya boleh menyimpan response 200 jadi ralat
 * tidak dikongsi - request seterusnya cuba lagi.
 */
export async function cachedFetch(
  request: Request,
  cacheKey: string,
  ttlSeconds: number
): Promise<Response | null> {
  const cache = caches.default;
  const key = new Request(cacheKey, { method: 'GET' });

  const hit = await cache.match(key);
  if (hit) return hit;

  const response = await fetch(request);
  if (!response.ok) return null;

  const copy = response.clone();
  await cache.put(
    key,
    new Response(copy.body, {
      status: 200,
      headers: {
        'Cache-Control': `public, max-age=${ttlSeconds}`,
        'Content-Type': copy.headers.get('Content-Type') ?? 'application/octet-stream',
      },
    })
  );

  return response;
}

/**
 * Cache-Control untuk kad OG.
 *
 * `s-maxage` penting: ia mengawal cache CDN Pages, jadi kad dikongsi
 * tanpa membebankan Worker. Satu hari sepadan dengan kitaran snapshot
 * harian - kad hero perlu segar apabila kadar bertukar.
 */
export const OG_CACHE_CONTROL = 'public, max-age=86400, s-maxage=86400';
