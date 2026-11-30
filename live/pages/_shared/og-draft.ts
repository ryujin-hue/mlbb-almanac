/**
 * Kad Open Graph untuk ringkasan draf - 1200x630 PNG.
 *
 * Berbeza daripada kad hero, kad ini tidak memerlukan panggilan Worker:
 * senarai pick dan ban datang terus daripada query string (`bp`, `rp`,
 * `bb`, `rb`), jadi kad adalah-deterministik dan pantas.
 */

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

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

/** Warna pasukan - biru (cyan) dan merah (coral). */
export const BLUE = COLORS.live;
export const RED = COLORS.fall;

export interface OgDraftCard {
  bluePicks: readonly string[];
  redPicks: readonly string[];
  blueBans: readonly string[];
  redBans: readonly string[];
  /** URL asal - dicetak di kaki kad. */
  sourceUrl?: string | null;
}

/** Pisah senarai - `~` bukan `,` (sama seperti URL state draf di web). */
export function parseDraftList(value: string | null): string[] {
  if (!value) return [];
  return value
    .split('~')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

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

/**
 * Satu baris pick: blok inisial berwarna pasukan + nama hero.
 *
 * Portrait tidak digunakan di sini - 10 potret bermakna 10 request luar
 * untuk satu kad, dan senarai nama sudah cukup untuk soaked boleh kongsi.
 */
function pickRow(
  name: string,
  color: string,
  x: number,
  baseline: number
): string {
  const label = escapeXml(name);
  const mark = escapeXml(initials(name));
  return `
    <g>
      <rect x="${x}" y="${baseline - 30}" width="36" height="36" rx="8" fill="${color}" fill-opacity="0.16" stroke="${color}" stroke-opacity="0.5" stroke-width="1"/>
      <text x="${x + 18}" y="${baseline - 5}" text-anchor="middle" font-size="16" font-weight="bold" fill="${color}">${mark}</text>
      <text x="${x + 50}" y="${baseline}" font-size="26" font-weight="bold" fill="${COLORS.text}">${label}</text>
    </g>`;
}

/** Baris ban: nama kecil dengan garis silang, warna redup. */
function banChip(name: string, x: number, y: number, width: number): string {
  const label = escapeXml(name);
  const textWidth = Math.min(width - 16, label.length * 11 + 14);
  return `
    <g>
      <rect x="${x}" y="${y}" width="${textWidth}" height="28" rx="6" fill="${COLORS.surface2}" stroke="${COLORS.line}" stroke-width="1"/>
      <text x="${x + 8}" y="${y + 19}" font-size="15" fill="${COLORS.muted}">${label}</text>
      <line x1="${x + 4}" y1="${y + 20}" x2="${x + textWidth - 6}" y2="${y + 7}" stroke="${COLORS.fall}" stroke-opacity="0.7" stroke-width="1.5"/>
    </g>`;
}

function teamPanel(
  label: string,
  color: string,
  picks: readonly string[],
  bans: readonly string[],
  x: number
): string {
  const width = 510;
  const top = 130;
  const headerBaseline = top + 40;
  const pickStart = top + 74;

  const pickRows: string[] = [];
  for (let index = 0; index < 5; index += 1) {
    const name = picks[index];
    const baseline = pickStart + index * 54;
    if (name) {
      pickRows.push(pickRow(name, color, x + 20, baseline));
    } else {
      pickRows.push(
        `<g><rect x="${x + 20}" y="${baseline - 30}" width="36" height="36" rx="8" fill="none" stroke="${COLORS.line}" stroke-width="1" stroke-dasharray="3 3"/><text x="${x + 50}" y="${baseline}" font-size="26" fill="${COLORS.line}">—</text></g>`
      );
    }
  }

  const banChips: string[] = [];
  let cursor = x + 20;
  const chipY = top + 344;
  for (const ban of bans.slice(0, 5)) {
    const chipWidth = Math.min(120, ban.length * 11 + 20);
    if (cursor + chipWidth > x + width - 20) break;
    banChips.push(banChip(ban, cursor, chipY, chipWidth));
    cursor += chipWidth + 8;
  }

  return `
  <g>
    <rect x="${x}" y="${top}" width="${width}" height="400" rx="18" fill="${COLORS.surface}" stroke="${COLORS.line}" stroke-width="1"/>
    <rect x="${x}" y="${top}" width="${width}" height="4" rx="2" fill="${color}"/>
    <text x="${x + 20}" y="${headerBaseline}" font-size="24" font-weight="bold" fill="${color}" letter-spacing="2">${escapeXml(label)}</text>
    <text x="${x + width - 20}" y="${headerBaseline}" text-anchor="end" font-size="20" fill="${COLORS.muted}">${picks.length}/5 pick · ${bans.length}/5 ban</text>
    ${pickRows.join('\n    ')}
    <line x1="${x + 20}" y1="${top + 326}" x2="${x + width - 20}" y2="${top + 326}" stroke="${COLORS.line}" stroke-width="1"/>
    <text x="${x + 20}" y="${chipY - 10}" font-size="16" font-weight="bold" fill="${COLORS.muted}" letter-spacing="2">BANS</text>
    ${banChips.join('\n    ')}
  </g>`;
}

/**
 * Bina SVG kad draf.
 *
 * Slot kosong dilukis sebagai garis putus - supaya pembaca tahu draf itu
 * belum penuh, bukan bahawa ada hero yang hilang.
 */
export function buildDraftOgSvg(card: OgDraftCard): string {
  const footer = escapeXml(card.sourceUrl ?? 'mlbb-almanac.pages.dev');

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

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0B0F19"/>
      <stop offset="1" stop-color="#101D35"/>
    </linearGradient>
  </defs>

  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#bg)"/>
  ${gridLines.join('\n  ')}

  <text x="70" y="62" font-size="24" font-weight="bold" fill="${COLORS.text}" letter-spacing="3">MLBB ALMANAC</text>
  <line x1="70" y1="82" x2="300" y2="82" stroke="${COLORS.archive}" stroke-width="3"/>
  <text x="${OG_WIDTH - 70}" y="62" text-anchor="end" font-size="26" font-weight="bold" fill="${COLORS.text}">Draft Pick Simulator</text>
  <text x="${OG_WIDTH - 70}" y="88" text-anchor="end" font-size="18" fill="${COLORS.muted}">5v5 · 4 fasa · pick + ban</text>

  ${teamPanel('PASUKAN BIRU', BLUE, card.bluePicks, card.blueBans, 70)}
  ${teamPanel('PASUKAN MERAH', RED, card.redPicks, card.redBans, 620)}

  <line x1="70" y1="${OG_HEIGHT - 72}" x2="${OG_WIDTH - 70}" y2="${OG_HEIGHT - 72}" stroke="${COLORS.line}" stroke-width="1"/>
  <text x="70" y="${OG_HEIGHT - 36}" font-size="22" fill="${COLORS.muted}">${footer}</text>
  <text x="${OG_WIDTH - 70}" y="${OG_HEIGHT - 36}" text-anchor="end" font-size="22" fill="${COLORS.muted}">the link is the draft</text>
</svg>`;
}
