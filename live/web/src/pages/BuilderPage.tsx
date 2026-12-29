/**
 * Build & Loadout Calculator - /builder
 *
 * Enam slot item, satu battle spell, satu set emblem.
 * Lengkap dengan bar statistik gabungan, penunjuk visual had 40% CDR,
 * dan amaran pasif unik (ikon SVG bersih tanpa emoji).
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import { ErrorBoundary } from '../components/ErrorBoundary';
import { ShareCard } from '../components/ShareCard';
import { EmptyState, ErrorState, Icon, Portrait, SafeImg, TierBadge } from '../components/ui';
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

const MAX_SLOTS = 6;

/** Julat rujukan maksimum untuk bar statistik gabungan. */
const STAT_MAX: Partial<Record<BuildStatKey, number>> = {
  hp: 3500,
  mana: 1500,
  physicalAttack: 350,
  magicAttack: 450,
  adaptiveAttack: 250,
  physicalDefense: 220,
  magicDefense: 180,
  hybridDefense: 120,
  attackSpeed: 120,
  movementSpeed: 80,
  cooldownReduction: 40,
  hpRegen: 60,
  manaRegen: 30,
  lifesteal: 60,
  spellVamp: 50,
  physicalPenetration: 80,
  magicPenetration: 80,
  critChance: 100,
  critDamage: 100,
};

interface SpellOption {
  slug: string;
  name: string;
  cooldown: string;
  effect: string;
}

interface EmblemOption {
  slug: string;
  name: string;
  attributes: string;
  notes: string;
}

function writeQueryParam(name: string, value: string | null): void {
  const params = new URLSearchParams(window.location.search);
  if (value === null || value === '') params.delete(name);
  else params.set(name, value);

  const query = params.toString().replace(/%7E/g, '~');
  navigate(`${currentPath()}${query ? `?${query}` : ''}`, { replace: true });
}

function formatStatValue(key: BuildStatKey, value: number): string {
  if (!value) return '—';
  if (PERCENT_STATS.has(key)) {
    return `${Number.isInteger(value) ? String(value) : value.toFixed(1)}%`;
  }
  return formatNumber(value);
}

function ItemIcon({ item, size = 34 }: { item: CatalogueItem; size?: number }) {
  return (
    <SafeImg
      src={item.image}
      width={size}
      height={size}
      className="shrink-0 rounded-sm border border-line object-cover"
      fallbackText={item.name.slice(0, 1).toUpperCase()}
    />
  );
}

export function BuilderPage() {
  return (
    <div className="page">
      <header className="pagehead">
        <div className="pagehead__text">
          <h1 className="pagehead__title">Build Calculator</h1>
          <p className="pagehead__sub">
            Enam slot item, satu battle spell, satu set emblem. Keseluruhan build disimpan dalam URL.
          </p>
        </div>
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

  useEffect(() => {
    let cancelled = false;
    datasetApi
      .items()
      .then((payload) => {
        if (!cancelled) setDatasetItems(payload.items ?? []);
      })
      .catch((error: unknown) => {
        if (!cancelled) setDatasetError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    archiveApi
      .reference()
      .then((payload) => {
        if (!cancelled) setReference(payload);
      })
      .catch((error: unknown) => {
        if (!cancelled) setReferenceError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, []);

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

  const summary = useMemo(() => buildSummary(selectedItems, emblem), [selectedItems, emblem]);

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

  const cdrRaw = summary.cooldownReductionRaw;
  const cdrEffective = Math.min(cdrRaw, CDR_CAP);
  const cdrPct = Math.min(100, (cdrEffective / CDR_CAP) * 100);
  const extraStats = EXTRA_STAT_ORDER.filter((key) => summary.stats[key] !== 0);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)]">
      {/* Kiri: Hero + 6 Slot Loadout + Spell + Emblem */}
      <div className="order-1 flex min-w-0 flex-col gap-3">
        <section className="bento bento--pad" aria-label="Pilihan hero">
          <div className="panel__head">
            <h2 className="panel__title">Hero</h2>
            <span className="panel__hint">{selectedHero ? selectedHero.name : 'Belum dipilih'}</span>
            {selectedHero ? (
              <button
                type="button"
                className="btn btn--sm btn--ghost panel__action"
                onClick={() => setHero(null)}
              >
                Ganti
              </button>
            ) : null}
          </div>

          {selectedHero ? (
            <div className="slot slot--selected mb-2">
              <Portrait
                name={selectedHero.name}
                iconUrl={selectedHero.icon_url}
                portraitUrl={selectedHero.portrait_url}
                roles={selectedHero.roles}
                size={38}
              />
              <span className="slot__name">
                {selectedHero.name}
                <span className="block text-[11px] font-normal text-muted">
                  {selectedHero.roles.join(' · ') || '—'}
                </span>
              </span>
              <TierBadge tier={selectedHero.tier} />
            </div>
          ) : null}

          <HeroPicker heroes={heroes} selectedId={heroId} onSelect={setHero} />
        </section>

        <section className="bento bento--pad" aria-label="Slot item">
          <div className="panel__head">
            <h2 className="panel__title">Loadout 6 Slot</h2>
            <span className="panel__hint">
              {selectedItems.length}/{MAX_SLOTS}
            </span>
            {selectedItems.length > 0 || selectedSpell || selectedEmblem ? (
              <button
                type="button"
                className="btn btn--sm btn--ghost panel__action"
                onClick={clearBuild}
              >
                Reset
              </button>
            ) : null}
          </div>

          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {Array.from({ length: MAX_SLOTS }, (_, index) => {
              const item = selectedItems[index];
              return (
                <li key={`slot-${index}`} className={`slot${item ? ' slot--selected' : ''}`}>
                  <span className="slot__idx">{index + 1}</span>
                  {item ? (
                    <>
                      <ItemIcon item={item} size={32} />
                      <span className="slot__name">
                        <span className="block truncate">{item.name}</span>
                        {item.passive ? (
                          <span className="block truncate text-[10px] font-normal text-archive">
                            {item.passive.split(':')[0]}
                          </span>
                        ) : null}
                      </span>
                      <span className="slot__cost">{formatNumber(item.price)}g</span>
                      <button
                        type="button"
                        aria-label={`Buang ${item.name}`}
                        className="slot__remove"
                        onClick={() => removeItem(item.id)}
                      >
                        <Icon name="close" size={13} />
                      </button>
                    </>
                  ) : (
                    <span className="slot__name font-normal text-muted">Slot kosong</span>
                  )}
                </li>
              );
            })}
          </ul>

          {/* Battle spell */}
          <div className="mt-3 border-t border-line pt-3">
            <p className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-silver-dim">
              Battle Spell
            </p>
            {spells.length === 0 ? (
              <p className="mb-0 text-xs text-muted">Spell belum dimuatkan.</p>
            ) : (
              <>
                <div className="slot mb-1.5">
                  <span className="slot__idx">S</span>
                  <span className="slot__name">
                    {selectedSpell ? selectedSpell.name : <span className="font-normal text-muted">Tiada spell</span>}
                    {selectedSpell ? (
                      <span className="block text-[10px] font-normal text-muted">
                        CD {selectedSpell.cooldown}s · {selectedSpell.effect}
                      </span>
                    ) : null}
                  </span>
                  {selectedSpell ? (
                    <button
                      type="button"
                      aria-label={`Buang spell ${selectedSpell.name}`}
                      className="slot__remove"
                      onClick={() => setSpell(null)}
                    >
                      <Icon name="close" size={13} />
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
          <div className="mt-3 border-t border-line pt-3">
            <p className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-silver-dim">
              Set Emblem
            </p>
            {emblems.length === 0 ? (
              <p className="mb-0 text-xs text-muted">Emblem belum dimuatkan.</p>
            ) : (
              <>
                <div className="slot mb-1.5">
                  <span className="slot__idx">E</span>
                  <span className="slot__name">
                    {selectedEmblem ? selectedEmblem.name : <span className="font-normal text-muted">Tiada emblem</span>}
                    {selectedEmblem && selectedEmblem.attributes ? (
                      <span className="block text-[10px] font-normal text-muted">
                        {selectedEmblem.attributes}
                      </span>
                    ) : null}
                  </span>
                  {selectedEmblem ? (
                    <button
                      type="button"
                      aria-label={`Buang emblem ${selectedEmblem.name}`}
                      className="slot__remove"
                      onClick={() => setEmblem(null)}
                    >
                      <Icon name="close" size={13} />
                    </button>
                  ) : null}
                </div>
                <div className="pillrow">
                  {emblems.map((option) => (
                    <button
                      key={option.slug}
                      type="button"
                      className={`pillchip pillchip--gold${option.slug === emblemId ? ' pillchip--on' : ''}`}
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

      {/* Tengah: Katalog Item */}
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

        {archiveStatus === 'error' ? (
          <ErrorState
            title="Data unavailable"
            detail={archiveError ?? 'Katalog item tidak dapat dimuatkan.'}
            onRetry={reloadArchive}
          />
        ) : null}

        {datasetError ? (
          <div className="warn mt-2" role="alert">
            <Icon name="warning" size={14} className="warn__icon" />
            <span>
              Stat bonus item tidak dapat dimuatkan ({datasetError}). Katalog harga dan laluan build masih boleh digunakan.
            </span>
          </div>
        ) : null}

        {referenceError ? (
          <div className="warn mt-2" role="alert">
            <Icon name="warning" size={14} className="warn__icon" />
            <span>Battle spell dan set emblem tidak dapat dimuatkan ({referenceError}).</span>
          </div>
        ) : null}
      </section>

      {/* Kanan: Ringkasan, Meter CDR 40%, Bar Statistik Gabungan & Amaran */}
      <section className="bento bento--pad order-2 lg:order-3" aria-label="Ringkasan build">
        <div className="panel__head">
          <h2 className="panel__title">Ringkasan Stat</h2>
          <span className="panel__hint">masa nyata</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="statcell">
            <span className="statcell__label">Total gold</span>
            <span className="statcell__value" data-tone="gold">
              {formatNumber(summary.totalGold)}g
            </span>
            <span className="statcell__hint">
              {selectedItems.length} item · {summary.components.length} komponen
            </span>
          </div>
          <div className="statcell">
            <span className="statcell__label">Komponen unik</span>
            <span className="statcell__value">{formatNumber(summary.uniqueGold)}g</span>
            <span className="statcell__hint">fee {formatNumber(summary.combineGold)}g</span>
          </div>
        </div>

        {/* Penunjuk visual had 40% CDR */}
        <div className={`cdr-meter${summary.cooldownReductionCapped ? ' cdr-meter--capped' : ''}`}>
          <div className="cdr-meter__head">
            <span className="cdr-meter__label">Had Cooldown Reduction</span>
            <span className="cdr-meter__val">
              {cdrEffective}% / {CDR_CAP}%
            </span>
          </div>
          <div className="cdr-meter__track" role="progressbar" aria-valuenow={cdrEffective} aria-valuemin={0} aria-valuemax={CDR_CAP}>
            <div className="cdr-meter__fill" style={{ width: `${cdrPct}%` }} />
          </div>
          <div className="cdr-meter__meta">
            {summary.cooldownReductionCapped
              ? `CDR capped ${CDR_CAP}% · jumlah mentah ${formatStatValue('cooldownReduction', cdrRaw)}`
              : `Baki ruang ke had ${Math.max(0, CDR_CAP - cdrEffective)}%`}
          </div>
        </div>

        {/* Amaran had CDR & Pasif Unik */}
        {summary.cooldownReductionCapped ? (
          <div className="warn mt-2" role="alert">
            <Icon name="warning" size={14} className="warn__icon" />
            <span>
              CDR capped {CDR_CAP}% — jumlah CDR build ini{' '}
              {formatStatValue('cooldownReduction', cdrRaw)}, tetapi had dalam permainan ialah {CDR_CAP}%.
            </span>
          </div>
        ) : null}

        {summary.passiveOverlaps.map((overlap) => (
          <div className="warn warn--critical mt-2" key={overlap.passive} role="alert">
            <Icon name="warning" size={14} className="warn__icon" />
            <span>
              Passive unik <strong>&quot;{overlap.passive}&quot;</strong> dikongsi oleh{' '}
              {overlap.items.length} item: {overlap.items.join(', ')}. Hanya satu yang berkuat kuasa.
            </span>
          </div>
        ))}

        {summary.sharedComponents.length > 0 ? (
          <div className="warn warn--info mt-2" role="status">
            <Icon name="info" size={14} className="warn__icon" />
            <span>
              Komponen dikongsi: {summary.sharedComponents.map((c) => c.name).join(', ')}. Dikira sekali
              dalam kos unik ({formatNumber(summary.uniqueGold)}g), tetapi harga penuh ialah{' '}
              {formatNumber(summary.totalGold)}g.
            </span>
          </div>
        ) : null}

        {/* Bar statistik gabungan */}
        <div className="statbars">
          {CORE_STAT_ORDER.map((key) => {
            const val = summary.stats[key];
            const max = STAT_MAX[key] ?? 100;
            const pct = val > 0 ? Math.max(4, Math.min(100, (val / max) * 100)) : 0;
            return (
              <div className="statbar" key={key}>
                <span className="statbar__label">{STAT_LABEL[key]}</span>
                <span className="statbar__track">
                  <span
                    className={`statbar__fill${key === 'cooldownReduction' && summary.cooldownReductionCapped ? ' statbar__fill--gold' : ''}`}
                    style={{ width: `${pct}%` }}
                  />
                </span>
                <span className={`statbar__val${val === 0 ? ' statbar__val--zero' : ''}`}>
                  {formatStatValue(key, val)}
                </span>
              </div>
            );
          })}
        </div>

        {extraStats.length > 0 ? (
          <div className="mt-3 border-t border-line pt-2.5">
            <p className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
              Stat Tambahan
            </p>
            <div className="statbars" style={{ marginTop: 0 }}>
              {extraStats.map((key) => {
                const val = summary.stats[key];
                const max = STAT_MAX[key] ?? 100;
                const pct = val > 0 ? Math.max(4, Math.min(100, (val / max) * 100)) : 0;
                return (
                  <div className="statbar" key={key}>
                    <span className="statbar__label">{STAT_LABEL[key]}</span>
                    <span className="statbar__track">
                      <span className="statbar__fill statbar__fill--gold" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="statbar__val">{formatStatValue(key, val)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        <ShareButton />
      </section>
    </div>
  );
}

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
      <div className="toolbar__search mb-2">
        <Icon name="search" size={14} />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Cari hero…"
          aria-label="Cari hero"
          className="w-full"
        />
      </div>
      <ul className="builder-list m-0 flex max-h-[210px] list-none flex-col gap-1 overflow-y-auto p-0">
        {filtered.map((hero) => (
          <li key={hero.id}>
            <button
              type="button"
              aria-pressed={hero.id === selectedId}
              onClick={() => onSelect(hero.id === selectedId ? null : hero.id)}
              className={`slot w-full cursor-pointer text-left${hero.id === selectedId ? ' slot--selected' : ''}`}
            >
              <Portrait
                name={hero.name}
                iconUrl={hero.icon_url}
                portraitUrl={hero.portrait_url}
                roles={hero.roles}
                size={28}
              />
              <span className="slot__name">
                {hero.name}
                <span className="block text-[10px] font-normal text-muted">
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
            <p className="m-0 py-3 text-center text-xs text-muted">Tiada hero sepadan.</p>
          </li>
        ) : null}
      </ul>
    </>
  );
}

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
      <div className="toolbar__search mb-2">
        <Icon name="search" size={14} />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Cari item…"
          aria-label="Cari item"
          className="w-full"
        />
      </div>

      <div className="pillrow mb-1.5">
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

      <p className="mb-1.5 mt-0 font-mono text-[11px] text-muted">
        {filtered.length} item{disabled ? ' · semua 6 slot penuh' : ''}
      </p>

      <ul className="builder-list m-0 flex max-h-[540px] list-none flex-col gap-1 overflow-y-auto pr-0.5 p-0">
        {filtered.map((item) => {
          const equipped = selectedIds.includes(item.id);
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={equipped}
                disabled={disabled && !equipped}
                onClick={() => onToggle(item)}
                className={`slot w-full cursor-pointer text-left disabled:cursor-not-allowed disabled:opacity-35${
                  equipped ? ' slot--selected' : ''
                }`}
                title={item.passive ?? item.name}
              >
                <ItemIcon item={item} size={32} />
                <span className="slot__name">
                  <span className="block truncate">{item.name}</span>
                  <span className="block truncate text-[10px] font-normal text-muted">
                    {item.category}
                    {item.passive ? ` · ${item.passive.split(':')[0]}` : ''}
                  </span>
                </span>
                {equipped ? (
                  <span className="text-live">
                    <Icon name="check" size={14} />
                  </span>
                ) : (
                  <span className="slot__cost">{formatNumber(item.price)}g</span>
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
              actionLabel="Reset filter"
              onAction={() => {
                setQuery('');
                setBucket('all');
              }}
            />
          </li>
        ) : null}
      </ul>
    </>
  );
}

function ShareButton() {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const copy = () => {
    const url = window.location.href;
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
      <button type="button" className="sharebtn" onClick={copy}>
        {copied ? 'Pautan disalin' : 'Salin pautan build'}
      </button>
      <span className="text-[11px] text-muted">membawa hero, item, spell &amp; emblem.</span>
    </div>
  );
}
