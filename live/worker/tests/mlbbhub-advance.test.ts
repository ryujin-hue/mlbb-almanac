import assert from 'node:assert/strict';
import test from 'node:test';

import {
  fetchMlbbHubAdvanceNotes,
  parseMlbbHubAdvanceHtml,
  parseMlbbHubSitemap,
} from '../src/lib/mlbbhub-advance.ts';

const SAMPLE_SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://mlbbhub.com/patch-notes/original/2.2.38</loc><lastmod>2026-12-20</lastmod></url>
  <url><loc>https://mlbbhub.com/patch-notes/advanced/2.2.42</loc><lastmod>2026-12-17</lastmod></url>
  <url><loc>https://mlbbhub.com/patch-notes/advanced/2.2.44</loc><lastmod>2026-12-25</lastmod></url>
  <url><loc>https://example.com/patch-notes/advanced/9.9.99</loc><lastmod>2027-01-01</lastmod></url>
</urlset>`;

const SAMPLE_ADVANCE_HTML = `<!DOCTYPE html>
<html>
<head><title>MLBB Patch 2.2.44 (Advance Server) Notes: Buffs, Nerfs &amp; Changes</title></head>
<body>
  <script type="application/ld+json">{"@type":"NewsArticle","datePublished":"2026-12-25"}</script>
  <h1>MLBB Patch 2.2.44 (Advance Server) Notes</h1>
  <p><span class="text-base text-text-primary">New</span></p><ul>
    <li><a href="#hero-noctis"><span class="w-full truncate font-bold">Noctis</span></a></li>
  </ul>
  <p><span class="text-base text-text-primary">Buffs</span></p><ul>
    <li><a href="#hero-baxia"><span class="w-full truncate font-bold">Baxia</span></a></li>
  </ul>
  <p><span class="text-base text-text-primary">Nerfs</span></p><ul>
    <li><a href="#hero-xavier"><span class="w-full truncate font-bold">Xavier</span></a></li>
  </ul>
  <article>NO Noctis New This week, the new hero [Noctis] will be available to everyone on the Advanced Server.</article>
  <div id="hero-baxia" class="card">
    <p>Slightly improved early-game jungle clear speed and damage.</p>
    <div id="hero-baxia-details">
      <div>Skill 2 Base Damage 120-220 → 140-240</div>
      <div>Cooldown 10s → 8.5s</div>
    </div>
  </div>
  <div id="hero-xavier" class="card">
    <p>Reduced late-game burst scaling slightly.</p>
    <div id="hero-xavier-details">
      <div>Ultimate Base Damage 650-1050 → 600-960</div>
    </div>
  </div>
  <h2>System &amp; Battlefield</h2>
  <h3>System Adjustments</h3>
  <h4>Special Skill UI Optimizations</h4>
  <p>Improved visual clarity for special hero skill indicators.</p>
  <h2>Patch 2.2.44 FAQ</h2>
</body>
</html>`;

test('parseMlbbHubSitemap menapis hanya /patch-notes/advanced/ milik mlbbhub.com dan mengisih terbaru', () => {
  const entries = parseMlbbHubSitemap(SAMPLE_SITEMAP, 5);
  assert.equal(entries.length, 2);
  assert.equal(entries[0]?.version, '2.2.44');
  assert.equal(entries[0]?.lastmod, '2026-12-25');
  assert.equal(entries[1]?.version, '2.2.42');
});

test('parseMlbbHubAdvanceHtml mengekstrak NEW, BUFF, NERF, butiran kemahiran, dan sistem', () => {
  const payload = parseMlbbHubAdvanceHtml(SAMPLE_ADVANCE_HTML, {
    url: 'https://mlbbhub.com/patch-notes/advanced/2.2.44',
    version: '2.2.44',
    lastmod: '2026-12-25',
  });
  assert.equal(payload.available, true);
  assert.equal(payload.source_type, 'mlbbhub_advance');
  assert.equal(payload.data_status, 'fresh');
  assert.equal(payload.patch_version, '2.2.44');
  assert.equal(payload.date, '2026-12-25');

  const noctis = payload.changes.find((c) => c.slug === 'noctis');
  const baxia = payload.changes.find((c) => c.slug === 'baxia');
  const xavier = payload.changes.find((c) => c.slug === 'xavier');
  const sys = payload.changes.find((c) => c.kind === 'system');

  assert.equal(noctis?.category, 'NEW');
  assert.equal(baxia?.category, 'BUFF');
  assert.ok(baxia?.details.some((d) => d.includes('120-220 → 140-240')));
  assert.equal(xavier?.category, 'NERF');
  assert.equal(sys?.name, 'Special Skill UI Optimizations');
});

test('parseMlbbHubAdvanceHtml menolak HTML sekatan', () => {
  const blocked = parseMlbbHubAdvanceHtml(
    '<html><body>You have been blocked by network security</body></html>',
    { url: 'https://mlbbhub.com/patch-notes/advanced/2.2.44', version: '2.2.44' }
  );
  assert.equal(blocked.available, false);
  assert.equal(blocked.last_error_code, 'blocked_content');
  assert.equal(blocked.changes.length, 0);
});

test('fetchMlbbHubAdvanceNotes berfungsi secara hujung-ke-hujung dengan stub fetch', async () => {
  const stubFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('sitemap.xml')) return new Response(SAMPLE_SITEMAP, { status: 200 });
    return new Response(SAMPLE_ADVANCE_HTML, { status: 200 });
  };
  const payload = await fetchMlbbHubAdvanceNotes({ fetchImpl: stubFetch });
  assert.equal(payload.available, true);
  assert.equal(payload.patch_version, '2.2.44');
  assert.equal(payload.recent_posts.length, 2);
});
