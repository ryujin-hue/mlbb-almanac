/**
 * Build & Loadout Calculator - /builder
 *
 * Enam slot item, satu battle spell, satu set emblem. Semua keadaan
 * duduk dalam query string, jadi satu pautan sudah cukup untuk
 * menghantar build kepada rakan.
 *
 * Data datang dari tiga sumber:
 *   - Indeks hero (live API) - senarai hero untuk pemilih.
 *   - Arkib item - kategori bertingkat, harga gold, laluan build.
 *   - Dataset item + jadual rujukan arkib - bonus stat, passive, spell, emblem.
 *
 * Logik semua ada dalam `../lib/build` (tulen, boleh diuji); halaman ini
 * hanya memuat data, menggabungkan katalog, dan menulis ke URL.
 */
import { useEffect, useMemo, useState } from 'react';

import { ErrorBoundary } from '../components/ErrorBoundary';
import { ShareCard } from '../components/ShareCard';
import { EmptyState, ErrorState, Portrait } from '../components/ui';
import { useAlmanac } from '../data/AlmanacContext';
import { archiveApi, type ArchiveReference } from '../data/archive';
import { datasetApi, type DatasetItem } from '../data/dataset';
import type { SlimHero } from '../data/client';
import {
  BUCKET_LABEL,
  BUILD_BUCKETS,
  CORE_STAT_ORDER,
  CDR_CAP,
  EXTRA_STAT_ORDER,
  PERCENT_STATS,
  STAT_LABEL,
  buildSummary,
  decodeItemIds,
  encodeItemIds,
  mergeItemCatalogue,
  slugifyItem,
  type BuildBucket,
  type BuildEmblem,
  type BuildStatKey,
  type CatalogueItem,
} from '../lib/build';
import { formatNumber } from '../lib/format';
import { currentPath, currentUrl, navigate, useSearch } from '../router';

/** Bilangan slot item dalam satu build. */
const MAX_SLOTS = 6;

/** Option battle spell daripada jadual rujukan arkib. */
interface SpellOption {
  slug: string;
  name: string;
  cooldown: string;
  effect: string;
}

/** Option set emblem daripada jadual rujukan arkib. */
interface EmblemOption {
  slug: string;
  name: string;
  attributes: string;
  notes: string;
}

/**
 * Tulis satu parameter query tanpa menukar `~` kepada `%7E`.
 *
 * `URLSearchParams.toString()` akan percent-encode `~`, jadi pemisah
 * senarai item hilang dari URL yang dibaca manusia. Fungsi ini
 * menggantinya semula supaya pautan kelihatan seperti
 * `/builder?hero=alucard&items=war-axe~blade-of-despair~boots`.
 */
function writeQueryParam(name: string, value: string | null): void {
  const params = new URLSearchParams(window.location.search);
  if (value === null || value === '') params.delete(name);
  else params.set(name, value);

  const query = params.toString().replace(/%7E/g, '~');
  navigate(`${currentPath()}${query ? `?${query}` : ''}`, { replace: true });
}

/** Format nilai stat untuk sel statistik. */
function formatStatValue(key: BuildStatKey, value: number): string {
  if (!value) return '—';
  if (PERCENT_STATS.has(key)) {
    return `${Number.isInteger(value) ? String(value) : value.toFixed(1)}%`;
  }
  return formatNumber(value);
}

/** Ikon item - gambar arkib, atau kotak kosong bila tiada ikon. */
function ItemIcon({ item, size = 34 }: { item: CatalogueItem; size?: number }) {
  if (!item.image) {
    return (
      <span
        aria-hidden="true"
        className="inline-block shrink-0 rounded-sm border border-line bg-surface2"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <img
      src={item.image}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className="shrink-0 rounded-sm object-cover"
      style={{ width: size, height: size }}
    />
  );
}

export function BuilderPage() {
  return (
    <div className="page">
      <header className="pagehead">
        <h1 className="pagehead__title">Build Calculator</h1>
        <p className="pagehead__sub">
          Enam slot item, satu battle spell, satu set emblem. Keseluruhan
          build duduk dalam URL - satu pautan sudah cukup untuk dihantar
          kepada rakan.
        </p>
        <div className="pagehead__actions">
          <ShareCard
            cardUrl="/builder/og"
            title="Build Calculator — MLBB Almanac"
            text="Build 6 slot: kos emas, bonus stat dan amaran passive unik."
            shareUrl={currentUrl()}
          />
        </div>
      </header>

      <ErrorBoundary feature="Build Calculator">
        <BuilderWorkspace />
      </ErrorBoundary>
    </div>
  );
}

function BuilderWorkspace() {
  const { heroes, archive, archiveStatus, archiveError, reloadArchive } = useAlmanac();

  const [datasetItems, setDatasetItems] = useState<DatasetItem[] | null>(null);
  const [datasetError, setDatasetError] = useState<string | null>(null);
  const [reference, setReference] = useState<ArchiveReference | null>(null);
  const [referenceError, setReferenceError] = useState<string | null>(null);

  // Dataset stat item - dimuat sekali, murah (JSON sahaja).
  useEffect(() => {
    let cancelled = false;
    datasetApi
      .items()
      .then((payload) => {
        if (!cancelled) setDatasetItems(payload.items ?? []);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setDatasetError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Jadual rujukan: battle spell + set emblem.
  useEffect(() => {
    let cancelled = false;
    archiveApi
      .reference()
      .then((payload) => {
        if (!cancelled) setReference(payload);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setReferenceError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Keadaan build dibaca terus daripada URL - URL ialah sumber kebenaran.
  const search = useSearch();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const heroId = params.get('hero') ?? '';
  const itemIds = useMemo(() => decodeItemIds(params.get('items')), [params]);
  const spellId = params.get('spell') ?? '';
  const emblemId = params.get('emblem') ?? '';

  const catalogue = useMemo(
    () => mergeItemCatalogue(archive?.core.items ?? [], datasetItems ?? []),
    [archive, datasetItems]
  );

  const catalogueById = useMemo(() => {
    const map = new Map<string, CatalogueItem>();
    for (const item of catalogue) map.set(item.id, item);
    return map;
  }, [catalogue]);

  const selectedItems = useMemo(
    () =>
      itemIds
        .map((id) => catalogueById.get(id))
        .filter((item): item is CatalogueItem => Boolean(item)),
    [itemIds, catalogueById]
  );

  const spells = useMemo<SpellOption[]>(() => {
    const table = reference?.tables.find((entry) => entry.id === 'battle_spells');
    if (!table) return [];
    return table.rows
      .map((row) => ({
        slug: slugifyItem(row['spell'] ?? ''),
        name: row['spell'] ?? '',
        cooldown: row['cooldown_seconds'] ?? '',
        effect: row['effect'] ?? '',
      }))
      .filter((spell) => spell.slug.length > 0);
  }, [reference]);

  const emblems = useMemo<EmblemOption[]>(() => {
    const table = reference?.tables.find((entry) => entry.id === 'emblem_sets');
    if (!table) return [];
    return table.rows
      .map((row) => ({
        slug: slugifyItem(row['emblem_set'] ?? ''),
        name: row['emblem_set'] ?? '',
        attributes: row['base_attributes'] ?? '',
        notes: row['notes'] ?? '',
      }))
      .filter((emblem) => emblem.slug.length > 0);
  }, [reference]);

  const selectedHero = heroes.find((hero) => hero.id === heroId) ?? null;
  const selectedSpell = spells.find((spell) => spell.slug === spellId) ?? null;
  const selectedEmblem = emblems.find((emblem) => emblem.slug === emblemId) ?? null;

  const emblem = useMemo<BuildEmblem | null>(
    () =>
      selectedEmblem
        ? {
            name: selectedEmblem.name,
            slug: selectedEmblem.slug,
            attributes: selectedEmblem.attributes,
          }
        : null,
    [selectedEmblem]
  );

  const summary = useMemo(
    () => buildSummary(selectedItems, emblem),
    [selectedItems, emblem]
  );

  const setHero = (id: string | null) => writeQueryParam('hero', id);
  const setSpell = (slug: string | null) => writeQueryParam('spell', slug);
  const setEmblem = (slug: string | null) => writeQueryParam('emblem', slug);

  const toggleItem = (item: CatalogueItem) => {
    const current = itemIds.filter((id) => catalogueById.has(id));
    if (current.includes(item.id)) {
      writeQueryParam('items', encodeItemIds(current.filter((id) => id !== item.id)));
      return;
    }
    if (current.length >= MAX_SLOTS) return;
    writeQueryParam('items', encodeItemIds([...current, item.id]));
  };

  const removeItem = (id: string) => {
    writeQueryParam('items', encodeItemIds(itemIds.filter((entry) => entry !== id)));
  };

  const clearBuild = () => {
    const current = new URLSearchParams(window.location.search);
    current.delete('hero');
    current.delete('items');
    current.delete('spell');
    current.delete('emblem');
    const query = current.toString().replace(/%7E/g, '~');
    navigate(`${currentPath()}${query ? `?${query}` : ''}`, { replace: true });
  };

  const archiveFailed = archiveStatus === 'error';

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_minmax(0,1fr)]">
      {/* ---------------------------------------------- kiri: hero + slot */}
      <div className="order-1 flex flex-col gap-3">
        <section className="bento bento--pad" aria-label="Pilihan hero">
          <div className="panel__head">
            <h2 className="panel__title">Hero</h2>
            <span className="panel__hint">
              {selectedHero ? selectedHero.name : 'Belum dipilih'}
            </span>
            {selectedHero ? (
              <button
                type="button"
                className="panel__action min-h-11 cursor-pointer rounded-sm border border-line bg-surface2 px-3 text-xs font-semibold text-ink"
                onClick={() => setHero(null)}
              >
                Ganti
              </button>
            ) : null}
          </div>

          {selectedHero ? (
            <div className="slot mb-2">
              <Portrait
                name={selectedHero.name}
                iconUrl={selectedHero.icon_url}
                portraitUrl={selectedHero.portrait_url}
                roles={selectedHero.roles}
                size={40}
              />
              <span className="slot__name">
                {selectedHero.name}
                <span className="block text-xs font-normal text-muted">
                  {selectedHero.roles.join(' · ') || '—'}
                </span>
              </span>
              {selectedHero.tier ? (
                <span className="tier" data-tier={selectedHero.tier}>
                  {selectedHero.tier}
                </span>
              ) : null}
            </div>
          ) : null}

          <HeroPicker heroes={heroes} selectedId={heroId} onSelect={setHero} />
        </section>

        <section className="bento bento--pad" aria-label="Slot item">
          <div className="panel__head">
            <h2 className="panel__title">Loadout</h2>
            <span className="panel__hint">
              {selectedItems.length}/{MAX_SLOTS} item
            </span>
            {selectedItems.length > 0 || selectedSpell || selectedEmblem ? (
              <button
                type="button"
                className="panel__action min-h-11 cursor-pointer rounded-sm border border-line bg-surface2 px-3 text-xs font-semibold text-muted"
                onClick={clearBuild}
              >
                Reset
              </button>
            ) : null}
          </div>

          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {Array.from({ length: MAX_SLOTS }, (_, index) => {
              const item = selectedItems[index];
              return (
                <li key={`slot-${index}`} className="slot">
                  <span className="slot__idx">{index + 1}</span>
                  {item ? (
                    <>
                      <ItemIcon item={item} />
                      <span className="slot__name">
                        {item.name}
                        {item.passive ? (
                          <span className="block text-xs font-normal text-muted">
                            {item.passive.split(':')[0]}
                          </span>
                        ) : null}
                      </span>
                      <span className="slot__cost">{formatNumber(item.price)}</span>
                      <button
                        type="button"
                        aria-label={`Buang ${item.name}`}
                        className="min-h-11 min-w-11 cursor-pointer rounded-sm border border-line bg-surface px-2 text-sm font-bold text-muted hover:border-live hover:text-live"
                        onClick={() => removeItem(item.id)}
                      >
                        ✕
                      </button>
                    </>
                  ) : (
                    <span className="slot__name text-muted">Slot kosong</span>
                  )}
                </li>
              );
            })}
          </ul>

          {/* Battle spell */}
          <div className="mt-3">
            <p className="mb-1 text-xs font-bold text-ink">Battle spell</p>
            {spells.length === 0 ? (
              <p className="mb-0 text-xs text-muted">Spell belum dimuatkan.</p>
            ) : (
              <>
                <div className="slot mb-1">
                  <span className="slot__idx">S</span>
                  <span className="slot__name">
                    {selectedSpell ? selectedSpell.name : 'Tiada spell'}
                    {selectedSpell ? (
                      <span className="block text-xs font-normal text-muted">
                        Cooldown {selectedSpell.cooldown}s · {selectedSpell.effect}
                      </span>
                    ) : null}
                  </span>
                  {selectedSpell ? (
                    <button
                      type="button"
                      aria-label={`Buang spell ${selectedSpell.name}`}
                      className="min-h-11 min-w-11 cursor-pointer rounded-sm border border-line bg-surface px-2 text-sm font-bold text-muted hover:border-live hover:text-live"
                      onClick={() => setSpell(null)}
                    >
                      ✕
                    </button>
                  ) : null}
                </div>
                <div className="pillrow">
                  {spells.map((spell) => (
                    <button
                      key={spell.slug}
                      type="button"
                      className={`pillchip${spell.slug === spellId ? ' pillchip--on' : ''}`}
                      aria-pressed={spell.slug === spellId}
                      onClick={() => setSpell(spell.slug === spellId ? null : spell.slug)}
                    >
                      {spell.name}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Emblem set */}
          <div className="mt-3">
            <p className="mb-1 text-xs font-bold text-ink">Set emblem</p>
            {emblems.length === 0 ? (
              <p className="mb-0 text-xs text-muted">Emblem belum dimuatkan.</p>
            ) : (
              <>
                <div className="slot mb-1">
                  <span className="slot__idx">E</span>
                  <span className="slot__name">
                    {selectedEmblem ? selectedEmblem.name : 'Tiada emblem'}
                    {selectedEmblem && selectedEmblem.attributes ? (
                      <span className="block text-xs font-normal text-muted">
                        {selectedEmblem.attributes}
                      </span>
                    ) : null}
                  </span>
                  {selectedEmblem ? (
                    <button
                      type="button"
                      aria-label={`Buang emblem ${selectedEmblem.name}`}
                      className="min-h-11 min-w-11 cursor-pointer rounded-sm border border-line bg-surface px-2 text-sm font-bold text-muted hover:border-live hover:text-live"
                      onClick={() => setEmblem(null)}
                    >
                      ✕
                    </button>
                  ) : null}
                </div>
                <div className="pillrow">
                  {emblems.map((option) => (
                    <button
                      key={option.slug}
                      type="button"
                      className={`pillchip pillchip--gold${
                        option.slug === emblemId ? ' pillchip--on' : ''
                      }`}
                      aria-pressed={option.slug === emblemId}
                      onClick={() => setEmblem(option.slug === emblemId ? null : option.slug)}
                    >
                      {option.name}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      {/* ------------------------------------------- tengah: katalog item */}
      <section className="bento bento--pad order-3 lg:order-2" aria-label="Katalog item">
        <div className="panel__head">
          <h2 className="panel__title">Katalog item</h2>
          <span className="panel__hint">{catalogue.length} item</span>
        </div>

        {archiveStatus === 'loading' ? (
          <div aria-hidden="true">
            <div className="skel skel--line mb-2" />
            <div className="skel skel--card mb-2" />
            <div className="skel skel--card mb-2" />
            <div className="skel skel--card" />
          </div>
        ) : (
          <ItemCatalogue
            items={catalogue}
            selectedIds={itemIds}
            onToggle={toggleItem}
            disabled={selectedItems.length >= MAX_SLOTS}
          />
        )}

        {archiveFailed ? (
          <ErrorState
            title="Data unavailable"
            detail={archiveError ?? 'Katalog item tidak dapat dimuatkan.'}
            onRetry={reloadArchive}
          />
        ) : null}

        {datasetError ? (
          <div className="warn mt-2" role="alert">
            <span aria-hidden="true">⚠</span>
            <span>
              Stat bonus item tidak dapat dimuatkan ({datasetError}). Katalog
              harga dan laluan build masih boleh digunakan.
            </span>
          </div>
        ) : null}

        {referenceError ? (
          <div className="warn mt-2" role="alert">
            <span aria-hidden="true">⚠</span>
            <span>
              Battle spell dan set emblem tidak dapat dimuatkan ({referenceError}).
            </span>
          </div>
        ) : null}
      </section>

      {/* ------------------------------------------- kanan: ringkasan stat */}
      <section className="bento bento--pad order-2 lg:order-3" aria-label="Ringkasan build">
        <div className="panel__head">
          <h2 className="panel__title">Ringkasan</h2>
          <span className="panel__hint">dikira secara langsung</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="statcell">
            <span className="statcell__label">Total gold</span>
            <span className="statcell__value" data-tone="gold">
              {formatNumber(summary.totalGold)}
            </span>
            <span className="statcell__hint">
              {selectedItems.length} item · {summary.components.length} komponen unik
            </span>
          </div>
          <div className="statcell">
            <span className="statcell__label">Komponen unik</span>
            <span className="statcell__value">{formatNumber(summary.uniqueGold)}</span>
            <span className="statcell__hint">
              {summary.components.length} komponen · fee {formatNumber(summary.combineGold)}
            </span>
          </div>
        </div>

        {summary.cooldownReductionCapped ? (
          <div className="warn mt-2" role="alert">
            <span aria-hidden="true">⚠</span>
            <span>
              CDR capped {CDR_CAP}% - jumlah CDR build ini{' '}
              {formatStatValue('cooldownReduction', summary.cooldownReductionRaw)}, tetapi had
              dalam permainan ialah {CDR_CAP}%.
            </span>
          </div>
        ) : null}

        {summary.passiveOverlaps.map((overlap) => (
          <div className="warn mt-2" key={overlap.passive} role="alert">
            <span aria-hidden="true">⚠</span>
            <span>
              Passive unik &quot;{overlap.passive}&quot; dikongsi oleh{' '}
              {overlap.items.length} item: {overlap.items.join(', ')}. Hanya satu
              yang akan berkuat kuasa.
            </span>
          </div>
        ))}

        {summary.sharedComponents.length > 0 ? (
          <div className="warn mt-2" role="status">
            <span aria-hidden="true">ℹ</span>
            <span>
              Komponen dikongsi antara item:{' '}
              {summary.sharedComponents.map((component) => component.name).join(', ')}.{' '}
              Komponen itu dikira sekali sahaja dalam senarai unik
              ({formatNumber(summary.uniqueGold)} gold), tetapi setiap item tetap
              dibayar dengan harga penuhnya ({formatNumber(summary.totalGold)} gold
              jumlah).
            </span>
          </div>
        ) : null}

        <div className="mt-3 grid grid-cols-2 gap-2">
          {CORE_STAT_ORDER.map((key) => (
            <div className="statcell" key={key}>
              <span className="statcell__label">{STAT_LABEL[key]}</span>
              <span
                className="statcell__value"
                data-tone={summary.stats[key] ? 'live' : undefined}
              >
                {formatStatValue(key, summary.stats[key])}
              </span>
              {key === 'cooldownReduction' && summary.cooldownReductionCapped ? (
                <span className="statcell__hint">CDR capped {CDR_CAP}%</span>
              ) : null}
            </div>
          ))}
        </div>

        {EXTRA_STAT_ORDER.some((key) => summary.stats[key] !== 0) ? (
          <div className="mt-2 grid grid-cols-2 gap-2">
            {EXTRA_STAT_ORDER.filter((key) => summary.stats[key] !== 0).map((key) => (
              <div className="statcell" key={key}>
                <span className="statcell__label">{STAT_LABEL[key]}</span>
                <span className="statcell__value" data-tone="live">
                  {formatStatValue(key, summary.stats[key])}
                </span>
              </div>
            ))}
          </div>
        ) : null}

        <ShareButton />
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ komponen

/** Pemilih hero - carian + senarai. */
function HeroPicker({
  heroes,
  selectedId,
  onSelect,
}: {
  heroes: readonly SlimHero[];
  selectedId: string;
  onSelect: (id: string | null) => void;
}) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = needle
      ? heroes.filter(
          (hero) =>
            hero.name.toLowerCase().includes(needle) ||
            hero.roles.some((role) => role.toLowerCase().includes(needle))
        )
      : heroes;
    return matches.slice(0, 40);
  }, [heroes, query]);

  return (
    <>
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Cari hero…"
        aria-label="Cari hero"
        className="mb-2 min-h-11 w-full rounded-sm border border-line bg-surface px-3 py-2 text-sm text-ink"
      />
      <ul className="m-0 max-h-[240px] list-none overflow-y-auto p-0">
        {filtered.map((hero) => (
          <li key={hero.id}>
            <button
              type="button"
              aria-pressed={hero.id === selectedId}
              onClick={() => onSelect(hero.id === selectedId ? null : hero.id)}
              className={`slot w-full cursor-pointer text-left ${
                hero.id === selectedId ? 'border-live' : ''
              }`}
            >
              <Portrait
                name={hero.name}
                iconUrl={hero.icon_url}
                portraitUrl={hero.portrait_url}
                roles={hero.roles}
                size={32}
              />
              <span className="slot__name">
                {hero.name}
                <span className="block text-xs font-normal text-muted">
                  {hero.roles.join(' · ') || '—'}
                </span>
              </span>
            </button>
          </li>
        ))}
        {heroes.length === 0 ? (
          <li>
            <p className="m-0 py-3 text-center text-xs text-muted">
              Indeks hero tidak tersedia. Cuba lagi sebentar nanti.
            </p>
          </li>
        ) : filtered.length === 0 ? (
          <li>
            <p className="m-0 py-3 text-center text-xs text-muted">
              Tiada hero sepadan dengan carian.
            </p>
          </li>
        ) : null}
      </ul>
      {heroes.length > 40 ? (
        <p className="mt-1 mb-0 text-xs text-muted">
          Papar 40 hero pertama daripada {heroes.length} - gunakan carian untuk
          menyempitkan.
        </p>
      ) : null}
    </>
  );
}

/** Katalog item - carian + penapis bucket + senarai. */
function ItemCatalogue({
  items,
  selectedIds,
  onToggle,
  disabled,
}: {
  items: readonly CatalogueItem[];
  selectedIds: readonly string[];
  onToggle: (item: CatalogueItem) => void;
  disabled: boolean;
}) {
  const [query, setQuery] = useState('');
  const [bucket, setBucket] = useState<BuildBucket | 'all'>('all');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((item) => {
      if (bucket !== 'all' && !item.buckets.includes(bucket)) return false;
      if (!needle) return true;
      return (
        item.name.toLowerCase().includes(needle) ||
        item.category.toLowerCase().includes(needle) ||
        (item.passive ?? '').toLowerCase().includes(needle)
      );
    });
  }, [items, query, bucket]);

  return (
    <>
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Cari item…"
        aria-label="Cari item"
        className="mb-2 min-h-11 w-full rounded-sm border border-line bg-surface px-3 py-2 text-sm text-ink"
      />

      <div className="pillrow">
        <button
          type="button"
          className={`pillchip${bucket === 'all' ? ' pillchip--on' : ''}`}
          aria-pressed={bucket === 'all'}
          onClick={() => setBucket('all')}
        >
          Semua
        </button>
        {BUILD_BUCKETS.map((option) => (
          <button
            key={option}
            type="button"
            className={`pillchip${bucket === option ? ' pillchip--on' : ''}`}
            aria-pressed={bucket === option}
            onClick={() => setBucket(option)}
          >
            {BUCKET_LABEL[option]}
          </button>
        ))}
      </div>

      <p className="mb-1 mt-0 text-xs text-muted">
        {filtered.length} item
        {disabled ? ' - semua 6 slot penuh' : ''}
      </p>

      <ul className="m-0 max-h-[520px] list-none overflow-y-auto p-0">
        {filtered.map((item) => {
          const equipped = selectedIds.includes(item.id);
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={equipped}
                disabled={disabled && !equipped}
                onClick={() => onToggle(item)}
                className={`slot w-full cursor-pointer text-left disabled:cursor-not-allowed disabled:opacity-40 ${
                  equipped ? 'border-live' : ''
                }`}
                title={item.passive ?? item.name}
              >
                <ItemIcon item={item} />
                <span className="slot__name">
                  {item.name}
                  <span className="block text-xs font-normal text-muted">
                    {item.category}
                    {item.passive ? ` · ${item.passive.split(':')[0]}` : ''}
                  </span>
                </span>
                {equipped ? (
                  <span className="slot__cost">✓</span>
                ) : (
                  <span className="slot__cost">{formatNumber(item.price)}</span>
                )}
              </button>
            </li>
          );
        })}
        {filtered.length === 0 ? (
          <li>
            <EmptyState
              title="Tiada item yang sepadan"
              detail="Cuba nama lain atau pilih bucket Semua."
            />
          </li>
        ) : null}
      </ul>
    </>
  );
}

/** Butang salin pautan build - pauta ini sudah mengandungi keseluruhan build. */
function ShareButton() {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    const url = window.location.href;
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="mt-3 flex items-center gap-2">
      <button type="button" className="sharebtn" onClick={copy}>
        {copied ? 'Pautan disalin' : 'Salin pautan build'}
      </button>
      <span className="text-xs text-muted">
        pautan ini membawa hero, item, spell, dan emblem.
      </span>
    </div>
  );
}
