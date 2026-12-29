/**
 * Kad Open Graph tambahan - kad laman.
 *
 * Semua kad perkongsi palet dan geometri yang sama seperti `og-card.ts`,
 * supaya satu halaman web tidak kelihatan seperti tiga produk berbeza.
 */
import { OG_HEIGHT, OG_WIDTH } from './og-card';

const COLORS = {
  bg: '#0B0F19',
  surface: '#121826',
  surface2: '#1A2332',
  line: '#243044',
  text: '#E8EEF7',
  muted: '#8B9BB4',
  live: '#00E5FF',
  archive: '#F5C518',
  rise: '#34D399',
  fall: '#F87171',
} as const;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Latar + grid geometri - dikongsi semua kad. */
function backdrop(): string {
  const gridLines: string[] = [];
  for (let x = 0; x <= OG_WIDTH; x += 40) {
    gridLines.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="${OG_HEIGHT}" stroke="#121826" stroke-width="1"/>`
    );
  }
  for (let y = 0; y <= OG_HEIGHT; y += 40) {
    gridLines.push(
      `<line x1="0" y1="${y}" x2="${OG_WIDTH}" y2="${y}" stroke="#121826" stroke-width="1"/>`
    );
  }
  return `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0B0F19"/>
      <stop offset="1" stop-color="#101D35"/>
    </linearGradient>
  </defs>
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#bg)"/>
  ${gridLines.join('\n  ')}
  <text x="90" y="66" font-size="24" font-weight="bold" fill="${COLORS.text}" letter-spacing="3">MLBB ALMANAC</text>
  <line x1="90" y1="86" x2="330" y2="86" stroke="${COLORS.archive}" stroke-width="3"/>`;
}

/** Kaki kad - URL sumber + label kanan. */
function footer(sourceUrl: string | null | undefined, right: string): string {
  return `
  <line x1="90" y1="${OG_HEIGHT - 76}" x2="${OG_WIDTH - 90}" y2="${OG_HEIGHT - 76}" stroke="${COLORS.line}" stroke-width="1"/>
  <text x="90" y="${OG_HEIGHT - 42}" font-size="22" fill="${COLORS.muted}">${escapeXml(
    sourceUrl ?? 'mlbb-almanac.pages.dev'
  )}</text>
  <text x="${OG_WIDTH - 90}" y="${OG_HEIGHT - 42}" text-anchor="end" font-size="22" fill="${COLORS.muted}">${escapeXml(
    right
  )}</text>`;
}

// -------------------------------------------------------------------- site

export interface OgSiteCard {
  headline: string;
  subline: string;
  sourceUrl?: string | null;
}

/** Kad umum laman - untuk halaman yang tiada kad khusus. */
export function buildSiteOgSvg(card: OgSiteCard): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
  ${backdrop()}
  <text x="90" y="230" font-size="78" font-weight="bold" fill="${COLORS.text}">${escapeXml(
    card.headline
  )}</text>
  <text x="90" y="292" font-size="30" fill="${COLORS.muted}">${escapeXml(card.subline)}</text>
  <rect x="90" y="340" width="180" height="46" rx="10" fill="${COLORS.live}" fill-opacity="0.16" stroke="${COLORS.live}" stroke-width="1.5"/>
  <text x="180" y="371" text-anchor="middle" font-size="22" font-weight="bold" fill="${COLORS.live}" letter-spacing="1.6">87 PATCHES</text>
  <rect x="290" y="340" width="180" height="46" rx="10" fill="${COLORS.archive}" fill-opacity="0.16" stroke="${COLORS.archive}" stroke-width="1.5"/>
  <text x="380" y="371" text-anchor="middle" font-size="22" font-weight="bold" fill="${COLORS.archive}" letter-spacing="1.6">133 HEROES</text>
  <rect x="490" y="340" width="180" height="46" rx="10" fill="${COLORS.rise}" fill-opacity="0.16" stroke="${COLORS.rise}" stroke-width="1.5"/>
  <text x="580" y="371" text-anchor="middle" font-size="22" font-weight="bold" fill="${COLORS.rise}" letter-spacing="1.6">104 ITEMS</text>
  <text x="90" y="470" font-size="24" fill="${COLORS.muted}">win rate · pick rate · ban rate · tier · patch history</text>
  ${footer(card.sourceUrl, 'patch history + live meta')}
</svg>`;
}
