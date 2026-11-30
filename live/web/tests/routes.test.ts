/**
 * Ujian `_routes.json` - senarai putih laluan Pages Functions.
 *
 * Wrangler menolak deploy dengan "Overlapping rules found" bila satu
 * peraturan yang berakhir dengan `/*` bertindan dengan peraturan lain yang
 * bermula dengan awalan yang sama. Fail ini mengkoproduksi algoritma
 * `hasOverlappingRules` daripada wrangler supaya ralat ini ditangkap dalam
 * ujian, bukan dalam langkah deploy.
 *
 * Dua peraturan Cloudflare Pages yang relevan:
 *  - wildcard `*` match SEBARANG bilangan segmen, jadi `/heroes/*`
 *    sudah menutup `/heroes/<slug>/og` - tidak perlukan peraturan
 *    `/heroes/<splat>/og` yang MENOLAK deploy.
 *  - `exclude` sentiasa menang atas `include`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

interface RoutesSpec {
  version: number;
  include: string[];
  exclude: string[];
}

const routesPath = fileURLToPath(new URL('../public/_routes.json', import.meta.url));
const spec = JSON.parse(readFileSync(routesPath, 'utf8')) as RoutesSpec;
const allRules = [...spec.include, ...spec.exclude];

/** Salinan algoritma `hasOverlappingRules` dalam wrangler (pages deploy). */
function findOverlap(rules: string[]): [string, string] | null {
  const splats = rules.filter((rule) => rule.endsWith('/*'));
  for (const current of splats) {
    const trimmed = current.slice(0, -1);
    for (const next of rules) {
      if (next !== current && next.startsWith(trimmed)) return [current, next];
    }
  }
  return null;
}

describe('_routes.json', () => {
  it('bentuk spec sah', () => {
    expect(spec.version).toBe(1);
    expect(Array.isArray(spec.include)).toBe(true);
    expect(Array.isArray(spec.exclude)).toBe(true);
    expect(spec.include.length).toBeGreaterThan(0);
  });

  it('semua peraturan bermula dengan /', () => {
    const bad = allRules.filter((rule) => !rule.startsWith('/'));
    expect(bad).toEqual([]);
  });

  it('tiada peraturan bertindan (ikut algoritma wrangler)', () => {
    expect(findOverlap(allRules)).toBeNull();
    expect(findOverlap(spec.include)).toBeNull();
    expect(findOverlap(spec.exclude)).toBeNull();
  });

  it('laluan yang perlu ada untuk middleware dan kad OG', () => {
    for (const rule of [
      '/',
      '/heroes/*',
      '/draft',
      '/draft/og',
      '/builder',
      '/builder/og',
      '/compare',
      '/compare/og',
      '/og/site',
      '/sitemap.xml',
      '/robots.txt',
      '/api/*',
      '/audio/*',
    ]) {
      expect(spec.include).toContain(rule);
    }
  });

  it('wildcard /heroes/* sudah menutup kad PNG hero', () => {
    // `/heroes/*/og` akan bertindan dengan `/heroes/*` dan menolak deploy.
    // Wildcard Cloudflare match mana-mana bilangan segmen, jadi `/heroes/*`
    // sudah mencapai `/heroes/<slug>/og`.
    expect(spec.include).not.toContain('/heroes/*/og');
    expect(findOverlap(spec.include)).toBeNull();
  });
});
