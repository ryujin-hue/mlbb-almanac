/**
 * Slug kanonik - nama -> id URL.
 *
 * Digunakan oleh endpoint OG untuk memadankan parameter URL dengan
 * nama dalam arkib. Hendaklah sama dengan `heroSlug()` dalam aplikasi web
 * (`live/web/src/data/archive.ts`) supaya pautan yang dikongsi dengan kad
 * sentiasa sepadan.
 */
export function canonicalSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Pisah senarai parameter URL.
 *
 * Pemisah `~` bukan `,` - `URLSearchParams` sudah decode nilai, jadi koma
 * akan memecahkan nama yang mengandungi koma ("Miya, Layla").
 */
export function splitList(value: string | null): string[] {
  if (!value) return [];
  return value
    .split('~')
    .map((entry) => entry.trim())
    .filter(Boolean);
}
