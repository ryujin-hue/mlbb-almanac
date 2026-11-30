/**
 * Compare - /compare
 *
 * Dua mod dalam satu halaman:
 *   A. Hero vs Hero       -> ?a=<slug>&b=<slug>
 *   B. Patch Time-Machine -> ?hero=<slug>&from=<versi>&to=<versi>
 *
 * Semua keadaan duduk dalam URL, jadi setiap paparan boleh dikongsi dan
 * butang "kembali" berfungsi seperti biasa. Mod dikesan daripada parameter
 * yang hadir (lihat `detectMode`), atau dipaksa dengan ?mode=hero|patch.
 *
 * Logik tulen (delta win rate, hubungan counter, julat patch) tinggal di
 * `lib/compare.ts`; halaman ini hanya memuat data dan memaparkannya.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { ErrorBoundary } from '../components/ErrorBoundary';
import { ShareCard } from '../components/ShareCard';
import { Delta, EmptyState, ErrorState, PatchTag, Portrait, TierBadge } from '../components/ui';
import { useAlmanac } from '../data/AlmanacContext';
import type { ArchiveHeroChange, ArchivePatch } from '../data/archive';
import {
  API,
  fetchJson,
  type CounterEdge,
  type CountersResponse,
  type SlimHero,
} from '../data/client';
import {
  changesBetween,
  counterBetween,
  detectMode,
  heroChangeList,
  latestChangeForHero,
  sortVersionsDesc,
  summarizeChanges,
  truncateDetail,
  winRateDelta,
  type CompareMode,
  type CounterRelationship,
} from '../lib/compare';
import { formatPercent } from '../lib/format';
import { Link, currentUrl, useQueryParam, useSearch } from '../router';

type LoadStatus = 'loading' | 'ready' | 'error';

export function ComparePage() {
  return (
    <div className="page">
      <header className="pagehead">
        <h1 className="pagehead__title">Bandingkan Hero</h1>
        <p className="pagehead__sub">
          Bandingkan dua hero secara langsung, atau putar semula patch lama untuk
          melihat bagaimana imbangan seorang hero berubah. Keadaan duduk dalam
          URL, jadi pautan ini boleh dihantar terus kepada rakan.
        </p>
        <div className="pagehead__actions">
          <ShareCard
            cardUrl="/compare/og"
            title="Bandingkan Hero — MLBB Almanac"
            text="Dua hero bersebelahan: kadar, tier dan hubungan counter."
            shareUrl={currentUrl()}
          />
        </div>
      </header>

      <ErrorBoundary feature="Compare">
        <CompareWorkspace />
      </ErrorBoundary>
    </div>
  );
}

// --------------------------------------------------------------- kawalan mod

function ModeSwitch({
  mode,
  onChange,
}: {
  mode: CompareMode;
  onChange: (mode: CompareMode) => void;
}) {
  return (
    <div className="bento bento--pad">
      <div className="pillrow">
        <button
          type="button"
          className={`pillchip ${mode === 'hero' ? 'pillchip--on' : ''}`}
          aria-pressed={mode === 'hero'}
          onClick={() => onChange('hero')}
        >
          Hero vs Hero
        </button>
        <button
          type="button"
          className={`pillchip ${mode === 'patch' ? 'pillchip--on' : ''}`}
          aria-pressed={mode === 'patch'}
          onClick={() => onChange('patch')}
        >
          Patch Time-Machine
        </button>
      </div>
      <p className="statcell__hint m-0">
        {mode === 'hero'
          ? 'Kadar langsung, tier, role, lane dan hubungan counter dua hero.'
          : 'Senarai perubahan imbangan seorang hero antara dua versi patch.'}
      </p>
    </div>
  );
}

// --------------------------------------------------------------- pilih hero

function HeroPicker({
  label,
  heroes,
  value,
  onSelect,
  tone,
}: {
  label: string;
  heroes: readonly SlimHero[];
  value: string;
  onSelect: (slug: string) => void;
  tone?: 'gold';
}) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();

  const matches = useMemo(() => {
    const filtered = needle
      ? heroes.filter(
          (hero) =>
            hero.name.toLowerCase().includes(needle) || hero.id.toLowerCase().includes(needle)
        )
      : heroes;
    // Hero yang sedang dipilih diletak di hadapan - tanpa itu ia boleh
    // tersembunyi dalam bar pill yang boleh digulir.
    const selected = filtered.find((hero) => hero.id === value);
    const rest = filtered.filter((hero) => hero.id !== value);
    return (selected ? [selected, ...rest] : rest).slice(0, 48);
  }, [heroes, needle, value]);

  return (
    <section className="bento bento--wide bento--pad" aria-label={label}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="statcell__label">{label}</span>
        <span className="statcell__hint">{heroes.length} hero</span>
      </div>

      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Cari hero…"
        aria-label={`Cari hero untuk ${label}`}
        className="min-h-11 w-full rounded-sm border border-line bg-surface px-3 py-2 text-sm text-ink"
      />

      <div className="pillrow mt-2">
        {matches.map((hero) => {
          const on = hero.id === value;
          const classes = ['pillchip'];
          if (tone) classes.push(`pillchip--${tone}`);
          if (on) classes.push('pillchip--on');
          return (
            <button
              key={hero.id}
              type="button"
              aria-pressed={on}
              onClick={() => onSelect(hero.id)}
              className={classes.join(' ')}
              title={`${hero.name} · ${hero.roles.join(', ')} · WR ${formatPercent(hero.win_rate)}`}
            >
              {hero.name}
            </button>
          );
        })}
        {matches.length === 0 ? (
          <span className="statcell__hint">Tiada hero sepadan dengan carian.</span>
        ) : null}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ kad hero

function HeroHeadCard({
  hero,
  side,
}: {
  hero: SlimHero | null;
  side: string;
}) {
  if (!hero) {
    return (
      <section className="bento bento--wide bento--pad" aria-label={`Hero ${side}`}>
        <span className="statcell__label">{side}</span>
        <p className="statcell__value m-0">—</p>
        <p className="statcell__hint m-0">Belum dipilih</p>
      </section>
    );
  }

  const subtitle = hero.title && hero.title.trim().length > 0
    ? hero.title
    : hero.roles.length > 0
      ? hero.roles.join(' · ')
      : '—';

  return (
    <section className="bento bento--wide bento--pad" aria-label={`Hero ${side}`}>
      <div className="flex items-center gap-3">
        <Portrait
          name={hero.name}
          iconUrl={hero.icon_url}
          portraitUrl={hero.portrait_url}
          roles={hero.roles}
          size={44}
        />
        <div className="min-w-0">
          <span className="statcell__label block">{side}</span>
          <Link to={`/heroes/${encodeURIComponent(hero.id)}`} className="cmp__value block truncate">
            {hero.name}
          </Link>
        </div>
        <span className="ml-auto">
          <TierBadge tier={hero.tier} />
        </span>
      </div>
      <p className="statcell__hint mt-2 mb-0">{subtitle}</p>
    </section>
  );
}

// ------------------------------------------------------------------ baris cmp

function CompareCell({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="cmp__row">
      <span className="cmp__label">{label}</span>
      <span className="cmp__value">{value}</span>
    </div>
  );
}

// ------------------------------------------------------------------- counter

function CounterPanel({
  relationship,
  nameA,
  nameB,
  status,
  error,
  onRetry,
}: {
  relationship: CounterRelationship | null;
  nameA: string;
  nameB: string;
  status: LoadStatus;
  error: string | null;
  onRetry: () => void;
}) {
  const winner = relationship ? (relationship.side === 'a' ? nameA : nameB) : nameA;
  const loser = relationship ? (relationship.side === 'a' ? nameB : nameA) : nameB;
  const reverseWinner = relationship ? (relationship.side === 'a' ? nameB : nameA) : nameB;
  const reverseLoser = relationship ? (relationship.side === 'a' ? nameA : nameB) : nameA;

  return (
    <section className="bento bento--pad" aria-label="Hubungan counter">
      <span className="statcell__label">Hubungan counter</span>

      {status === 'loading' ? (
        <div className="skel skel--line mt-2" />
      ) : status === 'error' ? (
        <ErrorState
          title="Data unavailable"
          detail={error ?? 'Matriks counter tidak dapat dimuatkan.'}
          onRetry={onRetry}
        />
      ) : !relationship ? (
        <p className="statcell__hint mt-2 mb-0">
          Tiada hubungan counter direkodkan antara {nameA} dan {nameB} dalam dataset ini.
        </p>
      ) : (
        <div className="mt-2">
          <p className="m-0 text-sm">
            <span className="cmp__value">{winner}</span> countering{' '}
            <span className="cmp__value">{loser}</span>
          </p>
          <p className="statcell__hint mt-1 mb-0">
            Kekuatan {formatScore(relationship.strength)} · Kelebihan{' '}
            {formatAdvantage(relationship.advantage)}
            {relationship.source ? ` · Sumber: ${relationship.source}` : ''}
          </p>

          {relationship.reverse ? (
            <p className="statcell__hint mt-1 mb-0">
              Sebaliknya: <span className="cmp__value">{reverseWinner}</span> countering{' '}
              <span className="cmp__value">{reverseLoser}</span> · Kekuatan{' '}
              {formatScore(relationship.reverse.strength)} · Kelebihan{' '}
              {formatAdvantage(relationship.reverse.advantage)}
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}

function formatScore(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toLocaleString('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatAdvantage(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toLocaleString('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} poin`;
}

// --------------------------------------------------------- perubahan terkini

function LatestChangeCard({
  label,
  change,
  status,
  error,
  onRetry,
}: {
  label: string;
  change: ArchiveHeroChange | null;
  status: LoadStatus;
  error: string | null;
  onRetry: () => void;
}) {
  return (
    <section className="bento bento--wide bento--pad" aria-label={`Perubahan terbaru ${label}`}>
      <span className="statcell__label">Perubahan terbaru · {label}</span>

      {status === 'loading' ? (
        <div className="skel skel--line mt-2" />
      ) : status === 'error' ? (
        <ErrorState
          title="Data unavailable"
          detail={error ?? 'Arkib tidak dapat dimuatkan.'}
          onRetry={onRetry}
        />
      ) : !change ? (
        <p className="statcell__hint mt-2 mb-0">
          Tiada perubahan balance direkodkan untuk hero ini dalam arkib.
        </p>
      ) : (
        <div className="mt-2">
          <div className="flex flex-wrap items-center gap-2">
            <PatchTag type={change.change_type} />
            {change.version ? (
              <Link to={`/patches/${encodeURIComponent(change.version)}`} className="cmp__value">
                {change.version}
              </Link>
            ) : (
              <span className="cmp__value">Tanpa versi</span>
            )}
            <span className="statcell__hint">{change.date}</span>
          </div>
          <p className="statcell__hint mt-2 mb-0" title={change.detail}>
            {truncateDetail(change.detail)}
          </p>
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ spatial

export function CompareWorkspace() {
  const {
    heroes,
    archive,
    archiveStatus,
    archiveError,
    reloadArchive,
    status,
  } = useAlmanac();

  const search = useSearch();
  const [aParam, writeA] = useQueryParam('a', '');
  const [bParam, writeB] = useQueryParam('b', '');
  const [heroParam, writeHero] = useQueryParam('hero', '');
  const [fromParam, writeFrom] = useQueryParam('from', '');
  const [toParam, writeTo] = useQueryParam('to', '');
  const [, writeMode] = useQueryParam('mode', '');

  // Mod dikesan daripada parameter URL - `mode` menang jika sah, jika tidak
  // parameter yang hadir yang menentukan mod.
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const mode = useMemo<CompareMode>(
    () =>
      detectMode({
        a: params.has('a') ? params.get('a') : null,
        b: params.has('b') ? params.get('b') : null,
        hero: params.has('hero') ? params.get('hero') : null,
        from: params.has('from') ? params.get('from') : null,
        to: params.has('to') ? params.get('to') : null,
        mode: params.has('mode') ? params.get('mode') : null,
      }),
    [params]
  );

  // Matriks counter - dimuat sekali, murah (hanya edge).
  const [edges, setEdges] = useState<CounterEdge[]>([]);
  const [countersStatus, setCountersStatus] = useState<LoadStatus>('loading');
  const [countersError, setCountersError] = useState<string | null>(null);
  const [countersNonce, setCountersNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    setCountersStatus('loading');
    setCountersError(null);

    fetchJson<CountersResponse>(API.counters(), { signal: controller.signal })
      .then((data) => {
        if (cancelled) return;
        if (!data.available) {
          setEdges([]);
          setCountersStatus('error');
          setCountersError('Matriks counter tidak tersedia pada Worker.');
          return;
        }
        setEdges(data.edges);
        setCountersStatus('ready');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setEdges([]);
        setCountersStatus('error');
        setCountersError(error instanceof Error ? error.message : String(error));
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [countersNonce]);

  const reloadCounters = () => setCountersNonce((value) => value + 1);

  const heroesById = useMemo(() => {
    const map = new Map<string, SlimHero>();
    for (const hero of heroes) map.set(hero.id.toLowerCase(), hero);
    return map;
  }, [heroes]);

  const heroA = heroesById.get(aParam.trim().toLowerCase()) ?? null;
  const heroB = heroesById.get(bParam.trim().toLowerCase()) ?? null;
  const heroTimeline = heroesById.get(heroParam.trim().toLowerCase()) ?? null;

  // Versi patch sebenar daripada arkib, terbaharu dahulu.
  const patches = useMemo<ArchivePatch[]>(() => archive?.core.patches ?? [], [archive]);
  const versions = useMemo(
    () => sortVersionsDesc(patches.map((patch) => patch.version)),
    [patches]
  );
  const patchDate = useMemo(() => {
    const map = new Map<string, string>();
    for (const patch of patches) map.set(patch.version, patch.date);
    return map;
  }, [patches]);

  // Versi daripada URL yang tiada dalam arkib (contoh pautan lama) tetap
  // dipaparkan sebagai pilihan - pengguna nampak apa yang sedang digunakan.
  const fromOptions = useMemo(
    () => (fromParam && !versions.includes(fromParam) ? [fromParam, ...versions] : versions),
    [versions, fromParam]
  );
  const toOptions = useMemo(
    () => (toParam && !versions.includes(toParam) ? [toParam, ...versions] : versions),
    [versions, toParam]
  );

  // Mod patch perlu dua versi - jika URL tidak menunjukkan, isi dengan
  // dua patch terkini supaya panel terus berguna.
  useEffect(() => {
    if (mode !== 'patch') return;
    if (fromParam || toParam) return;
    if (versions.length === 0) return;
    writeFrom(versions[1] ?? versions[0] ?? '');
    writeTo(versions[0] ?? '');
  }, [mode, fromParam, toParam, versions, writeFrom, writeTo]);

  const switchMode = (next: CompareMode) => {
    if (next === mode) return;
    writeMode(next);
  };

  // ------------------------------------------------------------- mod A data
  const relationship = useMemo(
    () => (heroA && heroB ? counterBetween(edges, heroA.id, heroB.id) : null),
    [edges, heroA, heroB]
  );

  const wrDelta = useMemo(
    () => (heroA && heroB ? winRateDelta(heroA.win_rate, heroB.win_rate) : null),
    [heroA, heroB]
  );

  const latestA = useMemo(
    () => (archive && heroA ? latestChangeForHero(heroChangeList(archive, heroA.name)) : null),
    [archive, heroA]
  );
  const latestB = useMemo(
    () => (archive && heroB ? latestChangeForHero(heroChangeList(archive, heroB.name)) : null),
    [archive, heroB]
  );

  // ------------------------------------------------------------- mod B data
  const windowChanges = useMemo(() => {
    if (!archive || !heroTimeline) return [];
    return changesBetween(heroChangeList(archive, heroTimeline.name), fromParam, toParam);
  }, [archive, heroTimeline, fromParam, toParam]);

  const summary = useMemo(() => summarizeChanges(windowChanges), [windowChanges]);

  if (status === 'loading' && heroes.length === 0) {
    return (
      <div className="bento bento--pad">
        <div className="skel skel--line mb-3" />
        <div className="skel skel--card mb-2" />
        <div className="skel skel--card" />
      </div>
    );
  }

  const metricRows: { label: string; value: (hero: SlimHero) => ReactNode }[] = [
    { label: 'Win rate', value: (hero) => formatPercent(hero.win_rate) },
    { label: 'Pick rate', value: (hero) => formatPercent(hero.pick_rate) },
    { label: 'Ban rate', value: (hero) => formatPercent(hero.ban_rate) },
    { label: 'Tier', value: (hero) => hero.tier ?? '—' },
    { label: 'Role', value: (hero) => (hero.roles.length > 0 ? hero.roles.join(', ') : '—') },
    { label: 'Lane', value: (hero) => (hero.lanes.length > 0 ? hero.lanes.join(', ') : '—') },
    { label: 'Jenis damage', value: (hero) => hero.damage_type ?? '—' },
    { label: 'Tahun keluaran', value: (hero) => hero.release_year ?? '—' },
  ];

  return (
    <>
      <ModeSwitch mode={mode} onChange={switchMode} />

      {mode === 'hero' ? (
        <>
          <div className="bentogrid">
            <HeroPicker
              label="Hero A"
              heroes={heroes}
              value={aParam}
              onSelect={(slug) => writeA(slug)}
            />
            <HeroPicker
              label="Hero B"
              heroes={heroes}
              value={bParam}
              onSelect={(slug) => writeB(slug)}
              tone="gold"
            />
          </div>

          <div className="bentogrid">
            <HeroHeadCard hero={heroA} side="Hero A" />
            <HeroHeadCard hero={heroB} side="Hero B" />
          </div>

          {!heroA || !heroB ? (
            <div className="bento bento--pad">
              <EmptyState
                title="Pilih dua hero untuk bermula"
                detail="Gunakan kotak carian di atas - kemudian kadar langsung, tier dan hubungan counter akan dipaparkan bersebelahan."
              />
            </div>
          ) : (
            <div className="bento bento--pad">
              <div className="cmp">
                <div>
                  <CompareCell label="Hero A" value={heroA.name} />
                  {metricRows.map((row) => (
                    <CompareCell key={row.label} label={row.label} value={row.value(heroA)} />
                  ))}
                </div>
                <div>
                  <CompareCell label="Hero B" value={heroB.name} />
                  {metricRows.map((row) => (
                    <CompareCell key={row.label} label={row.label} value={row.value(heroB)} />
                  ))}
                </div>
              </div>

              <div className="statcell mt-3">
                <span className="statcell__label">Selisih win rate (A − B)</span>
                <span className="statcell__value">
                  <Delta value={wrDelta} suffix=" poin" />
                </span>
                <span className="statcell__hint">Positif bermakna A lebih tinggi daripada B.</span>
              </div>
            </div>
          )}

          <CounterPanel
            relationship={relationship}
            nameA={heroA?.name ?? 'Hero A'}
            nameB={heroB?.name ?? 'Hero B'}
            status={countersStatus}
            error={countersError}
            onRetry={reloadCounters}
          />

          <div className="bentogrid">
            <LatestChangeCard
              label={heroA?.name ?? 'Hero A'}
              change={latestA}
              status={archiveStatus}
              error={archiveError}
              onRetry={reloadArchive}
            />
            <LatestChangeCard
              label={heroB?.name ?? 'Hero B'}
              change={latestB}
              status={archiveStatus}
              error={archiveError}
              onRetry={reloadArchive}
            />
          </div>
        </>
      ) : (
        <>
          <HeroPicker
            label="Hero"
            heroes={heroes}
            value={heroParam}
            onSelect={(slug) => writeHero(slug)}
          />

          <div className="bento bento--pad">
            <div className="bentogrid">
              <div className="bento--wide">
                <label className="block">
                  <span className="statcell__label block">Dari versi patch</span>
                  <select
                    value={fromParam}
                    onChange={(event) => writeFrom(event.target.value)}
                    className="mt-1 min-h-11 w-full rounded-sm border border-line bg-surface px-3 py-2 text-sm text-ink"
                  >
                    <option value="">Pilih versi…</option>
                    {fromOptions.map((version) => (
                      <option key={version} value={version}>
                        {version}
                        {patchDate.get(version) ? ` · ${patchDate.get(version)}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="bento--wide">
                <label className="block">
                  <span className="statcell__label block">Hingga versi patch</span>
                  <select
                    value={toParam}
                    onChange={(event) => writeTo(event.target.value)}
                    className="mt-1 min-h-11 w-full rounded-sm border border-line bg-surface px-3 py-2 text-sm text-ink"
                  >
                    <option value="">Pilih versi…</option>
                    {toOptions.map((version) => (
                      <option key={version} value={version}>
                        {version}
                        {patchDate.get(version) ? ` · ${patchDate.get(version)}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </div>

          {!heroTimeline || !fromParam || !toParam ? (
            <div className="bento bento--pad">
              <EmptyState
                title="Pilih hero dan dua versi patch"
                detail="Time-machine ini memaparkan setiap perubahan imbangan hero itu antara dua versi patch yang dipilih."
              />
            </div>
          ) : (
            <>
              <div className="bentogrid">
                <div className="statcell">
                  <span className="statcell__label">Buff</span>
                  <span className="statcell__value" data-tone="rise">
                    {summary.buffs}
                  </span>
                </div>
                <div className="statcell">
                  <span className="statcell__label">Nerf</span>
                  <span className="statcell__value" data-tone="fall">
                    {summary.nerfs}
                  </span>
                </div>
                <div className="statcell">
                  <span className="statcell__label">Adjust</span>
                  <span className="statcell__value">{summary.adjusts}</span>
                </div>
                <div className="statcell">
                  <span className="statcell__label">Rework</span>
                  <span className="statcell__value" data-tone="gold">
                    {summary.rewarks}
                  </span>
                </div>
              </div>

              <section className="bento bento--pad" aria-label="Senarai perubahan">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="statcell__label">
                    {heroTimeline.name} · {fromParam} → {toParam}
                  </span>
                  <span className="statcell__hint">{summary.total} perubahan balance</span>
                </div>

                {windowChanges.length === 0 ? (
                  <EmptyState
                    title="Tiada perubahan dalam julat ini"
                    detail={`${heroTimeline.name} tiada direkodkan berubah antara ${fromParam} dan ${toParam}.`}
                  />
                ) : (
                  <ul className="m-0 mt-2 list-none p-0">
                    {windowChanges.map((change, index) => (
                      <li className="cmp__row" key={`${change.version}-${change.change_type}-${index}`}>
                        <span className="min-w-0">
                          <span className="cmp__label block">
                            {change.version || 'Tanpa versi'} · {change.date}
                          </span>
                          <span className="cmp__value block text-xs font-normal">
                            {change.detail}
                          </span>
                          {change.old_value || change.new_value ? (
                            <span className="statcell__hint block">
                              {change.old_value || '—'} → {change.new_value || '—'}
                            </span>
                          ) : null}
                        </span>
                        <PatchTag type={change.change_type} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </>
      )}
    </>
  );
}
