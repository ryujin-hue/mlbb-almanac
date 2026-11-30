/**
 * Kad Open Graph tambahan - build, compare dan kad laman.
 *
 * Semua kad perkongsi palet dan geometri yang sama seperti `og-card.ts`,
 * supaya satu halaman web tidak kelihatan seperti tiga produk berbeza.
 */
import { OG_HEIGHT, OG_WIDTH, tierColor } from './og-card';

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

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return (parts[0] ?? '').slice(0, 2).toUpperCase();
  return `${(parts[0] ?? '').charAt(0)}${(parts[1] ?? '').charAt(0)}`.toUpperCase();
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

// ------------------------------------------------------------------- build

export interface OgBuildCard {
  heroName: string;
  /** Nama item, ikut turutan slot. */
  itemNames: readonly string[];
  /** Jumlah kos emas (0 = belum dijumlah). */
  totalGold: number | null;
  sourceUrl?: string | null;
}

/** Kad "/builder" - hero, senarai item dan jumlah kos emas. */
export function buildBuilderOgSvg(card: OgBuildCard): string {
  const hero = escapeXml(card.heroName || 'Build');
  const mark = escapeXml(initials(card.heroName || '?'));

  const slots: string[] = [];
  for (let index = 0; index < 6; index += 1) {
    const name = card.itemNames[index];
    const x = 90 + (index % 3) * 340;
    const y = 250 + Math.floor(index / 3) * 118;
    slots.push(
      name
        ? `<g>
             <rect x="${x}" y="${y}" width="320" height="96" rx="12" fill="${COLORS.surface}" stroke="${COLORS.line}" stroke-width="1"/>
             <rect x="${x + 16}" y="${y + 18}" width="60" height="60" rx="10" fill="${COLORS.surface2}" stroke="${COLORS.line}" stroke-width="1"/>
             <text x="${x + 46}" y="${y + 57}" text-anchor="middle" font-size="22" font-weight="bold" fill="${COLORS.muted}">${escapeXml(
               initials(name)
             )}</text>
             <text x="${x + 86}" y="${y + 45}" font-size="23" font-weight="bold" fill="${COLORS.text}">${escapeXml(
               name.length > 16 ? `${name.slice(0, 15)}…` : name
             )}</text>
             <text x="${x + 86}" y="${y + 74}" font-size="18" fill="${COLORS.muted}">slot ${index + 1}</text>
           </g>`
        : `<g>
             <rect x="${x}" y="${y}" width="320" height="96" rx="12" fill="none" stroke="${COLORS.line}" stroke-width="1" stroke-dasharray="5 5"/>
             <text x="${x + 155}" y="${y + 58}" text-anchor="middle" font-size="20" fill="${COLORS.line}">slot ${index + 1}</text>
           </g>`
    );
  }

  const gold =
    card.totalGold === null
      ? '—'
      : `${card.totalGold.toLocaleString('en-US')} gold`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
  ${backdrop()}
  <text x="90" y="180" font-size="64" font-weight="bold" fill="${COLORS.text}">${hero}</text>
  <rect x="90" y="198" width="64" height="64" rx="14" fill="${COLORS.surface2}" stroke="${COLORS.live}" stroke-opacity="0.5" stroke-width="2"/>
  <text x="122" y="240" text-anchor="middle" font-size="26" font-weight="bold" fill="${COLORS.live}">${mark}</text>
  <text x="176" y="222" font-size="22" fill="${COLORS.muted}">6-SLOT BUILD</text>
  <text x="176" y="252" font-size="26" font-weight="bold" fill="${COLORS.archive}">${escapeXml(gold)}</text>
  ${slots.join('\n  ')}
  ${footer(card.sourceUrl, 'build calculator')}
</svg>`;
}

// ----------------------------------------------------------------- compare

export interface OgCompareSide {
  name: string;
  tier: string | null;
  winRate: number | null;
}

export interface OgCompareCard {
  left: OgCompareSide;
  right: OgCompareSide;
  sourceUrl?: string | null;
}

function compareColumn(
  side: OgCompareSide,
  color: string,
  x: number
): string {
  const name = escapeXml(side.name || '?');
  const mark = escapeXml(initials(side.name || '?'));
  const tier = side.tier ?? '—';
  const tierColorValue = tierColor(side.tier);
  const win =
    side.winRate === null || !Number.isFinite(side.winRate)
      ? '—'
      : `${side.winRate.toFixed(2)}%`;

  return `
  <g>
    <rect x="${x}" y="140" width="470" height="380" rx="18" fill="${COLORS.surface}" stroke="${COLORS.line}" stroke-width="1"/>
    <rect x="${x}" y="140" width="470" height="4" rx="2" fill="${color}"/>
    <rect x="${x + 36}" y="180" width="96" height="96" rx="16" fill="${COLORS.surface2}" stroke="${color}" stroke-opacity="0.5" stroke-width="2"/>
    <text x="${x + 84}" y="238" text-anchor="middle" font-size="36" font-weight="bold" fill="${color}">${mark}</text>
    <text x="${x + 160}" y="222" font-size="34" font-weight="bold" fill="${COLORS.text}">${name}</text>
    <rect x="${x + 160}" y="240" width="62" height="32" rx="7" fill="${tierColorValue}"/>
    <text x="${x + 191}" y="263" text-anchor="middle" font-size="19" font-weight="bold" fill="#0B0F19">${escapeXml(tier)}</text>
    <text x="${x + 36}" y="330" font-size="18" fill="${COLORS.muted}" letter-spacing="1.6">WIN RATE</text>
    <text x="${x + 36}" y="380" font-size="46" font-weight="bold" fill="${COLORS.text}">${win}</text>
    <line x1="${x + 36}" y1="410" x2="${x + 434}" y2="410" stroke="${COLORS.line}" stroke-width="1"/>
    <text x="${x + 36}" y="452" font-size="18" fill="${COLORS.muted}" letter-spacing="1.6">PICK / BAN</text>
    <text x="${x + 36}" y="492" font-size="22" fill="${COLORS.text}">live meta snapshot</text>
  </g>`;
}

/** Kad "/compare" - dua hero bersebelahan. */
export function buildCompareOgSvg(card: OgCompareCard): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
  ${backdrop()}
  <text x="${OG_WIDTH / 2}" y="150" text-anchor="middle" font-size="56" font-weight="bold" fill="${COLORS.text}">VS</text>
  ${compareColumn(card.left, COLORS.live, 80)}
  ${compareColumn(card.right, COLORS.fall, 650)}
  ${footer(card.sourceUrl, 'compare heroes')}
</svg>`;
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
