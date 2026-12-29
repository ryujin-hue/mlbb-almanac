/**
 * Compare - /compare
 *
 * Dua mod dalam satu halaman:
 *   A. Hero vs Hero       -> ?a=<slug>&b=<slug> (Cyan vs Gold matrix)
 *   B. Patch Time-Machine -> ?hero=<slug>&from=<versi>&to=<versi>
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { ErrorBoundary } from '../components/ErrorBoundary';
import { ShareCard } from '../components/ShareCard';
import { ChangeValue, Delta, EmptyState, ErrorState, Icon, PatchTag, Portrait, TierBadge } from '../components/ui';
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
        <div className="pagehead__text">
          <h1 className="pagehead__title">Bandingkan Hero</h1>
          <p className="pagehead__sub">
            Kontras langsung dua hero (Hero A vs Hero B), atau putar semula garis masa perubahan patch seorang hero.
          </p>
        </div>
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

function ModeSwitch({
  mode,
  onChange,
}: {
  mode: CompareMode;
  onChange: (mode: CompareMode) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface px-3 py-2.5">
      <div className="toggle" role="group" aria-label="Mod perbandingan">
        <button
          type="button"
          className={`toggle__btn${mode === 'hero' ? ' toggle__btn--on' : ''}`}
          aria-pressed={mode === 'hero'}
          onClick={() => onChange('hero')}
        >
          Hero vs Hero
        </button>
        <button
          type="button"
          className={`toggle__btn${mode === 'patch' ? ' toggle__btn--on' : ''}`}
          aria-pressed={mode === 'patch'}
          onClick={() => onChange('patch')}
        >
          Patch Time-Machine
        </button>
      </div>
      <p className="m-0 text-xs text-muted">
        {mode === 'hero'
          ? 'Kadar langsung, tier, role, lane dan hubungan counter dua hero.'
          : 'Senarai perubahan imbangan seorang hero antara dua versi patch.'}
      </p>
    </div>
  );
}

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
    const selected = filtered.find((hero) => hero.id === value);
    const rest = filtered.filter((hero) => hero.id !== value);
    return (selected ? [selected, ...rest] : rest).slice(0, 48);
  }, [heroes, needle, value]);

  const accent = tone === 'gold' ? '#F5C518' : '#00E5FF';

  return (
    <section
      className="bento bento--wide bento--pad"
      style={{ borderTopWidth: 2, borderTopColor: accent }}
      aria-label={label}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="statcell__label" style={{ color: accent }}>
          {label}
        </span>
        <span className="statcell__hint">{heroes.length} hero</span>
      </div>

      <div className="toolbar__search">
        <Icon name="search" size={14} />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Cari hero…"
          aria-label={`Cari hero untuk ${label}`}
          className="w-full"
        />
      </div>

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
          <div className="flex items-center gap-2">
            <span className="statcell__hint">Tiada hero sepadan dengan carian.</span>
            <button type="button" className="btn btn--sm btn--ghost" onClick={() => setQuery('')}>
              Reset
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function HeroHeadCard({
  hero,
  side,
  tone,
}: {
  hero: SlimHero | null;
  side: string;
  tone: 'live' | 'gold';
}) {
  const accent = tone === 'gold' ? '#F5C518' : '#00E5FF';

  if (!hero) {
    return (
      <section
        className="bento bento--wide bento--pad cmp-headcard"
        style={{ borderLeftWidth: 3, borderLeftColor: accent }}
        aria-label={`Hero ${side}`}
      >
        <span className="statcell__label" style={{ color: accent }}>
          {side}
        </span>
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
    <section
      className="bento bento--wide bento--pad cmp-headcard"
      style={{ borderLeftWidth: 3, borderLeftColor: accent }}
      aria-label={`Hero ${side}`}
    >
      <div className="flex items-center gap-3">
        <Portrait
          name={hero.name}
          iconUrl={hero.icon_url}
          portraitUrl={hero.portrait_url}
          roles={hero.roles}
          size={46}
        />
        <div className="min-w-0 flex-1">
          <span className="statcell__label block" style={{ color: accent }}>
            {side}
          </span>
          <Link
            to={`/heroes/${encodeURIComponent(hero.id)}`}
            className="cmp__value block truncate text-base"
            title={hero.name}
          >
            {hero.name}
          </Link>
        </div>
        <span className="ml-auto shrink-0">
          <TierBadge tier={hero.tier} />
        </span>
      </div>
      <p className="statcell__hint mt-2 mb-0">{subtitle}</p>
    </section>
  );
}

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
  const winnerColor = relationship?.side === 'a' ? '#00E5FF' : '#F5C518';
  const reverseWinner = relationship ? (relationship.side === 'a' ? nameB : nameA) : nameB;
  const reverseLoser = relationship ? (relationship.side === 'a' ? nameA : nameB) : nameA;

  return (
    <section className="bento bento--pad" aria-label="Hubungan counter">
      <div className="panel__head">
        <h2 className="panel__title">Hubungan Counter</h2>
        <span className="panel__hint">matriks head-to-head</span>
      </div>

      {status === 'loading' ? (
        <div className="flex flex-col gap-2" aria-hidden="true">
          <div className="skel skel--strip" />
          <div className="skel skel--line" style={{ width: '58%' }} />
        </div>
      ) : status === 'error' ? (
        <ErrorState
          title="Data unavailable"
          detail={error ?? 'Matriks counter tidak dapat dimuatkan.'}
          onRetry={onRetry}
        />
      ) : !relationship ? (
        <p className="m-0 text-xs text-muted">
          Tiada hubungan counter direkodkan antara {nameA} dan {nameB} dalam dataset ini.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline gap-2 rounded-sm border border-line bg-bg px-3 py-2">
            <span className="font-mono text-sm font-bold" style={{ color: winnerColor }}>
              {winner}
            </span>
            <span className="text-xs text-muted">countering</span>
            <span className="font-mono text-sm font-bold text-ink">{loser}</span>
            <span className="ml-auto font-mono text-xs text-silver-dim">
              Kekuatan {formatScore(relationship.strength)} · Kelebihan {formatAdvantage(relationship.advantage)}
            </span>
          </div>

          {relationship.source ? (
            <p className="statcell__hint m-0">Sumber: {relationship.source}</p>
          ) : null}

          {relationship.reverse ? (
            <p className="statcell__hint m-0">
              Sebaliknya: <strong className="text-ink">{reverseWinner}</strong> countering{' '}
              {reverseLoser} · Kekuatan {formatScore(relationship.reverse.strength)} · Kelebihan{' '}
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

function LatestChangeCard({
  label,
  change,
  status,
  error,
  onRetry,
  tone,
}: {
  label: string;
  change: ArchiveHeroChange | null;
  status: LoadStatus;
  error: string | null;
  onRetry: () => void;
  tone: 'live' | 'gold';
}) {
  const accent = tone === 'gold' ? '#F5C518' : '#00E5FF';
  return (
    <section
      className="bento bento--wide bento--pad"
      style={{ borderTopWidth: 2, borderTopColor: accent }}
      aria-label={`Perubahan terbaru ${label}`}
    >
      <span className="statcell__label" style={{ color: accent }}>
        Perubahan terbaru · {label}
      </span>

      {status === 'loading' ? (
        <div className="mt-2 flex flex-col gap-2" aria-hidden="true">
          <div className="skel skel--line" style={{ width: '42%' }} />
          <div className="skel skel--line" style={{ width: '90%' }} />
        </div>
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
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <PatchTag type={change.change_type} />
            {change.version ? (
              <Link to={`/patches/${encodeURIComponent(change.version)}`} className="tbl__version">
                {change.version}
              </Link>
            ) : (
              <span className="cmp__value">Tanpa versi</span>
            )}
            <span className="statcell__hint mono">{change.date}</span>
          </div>
          <p className="m-0 text-xs text-body" title={change.detail}>
            {truncateDetail(change.detail)}
          </p>
          {change.old_value || change.new_value ? (
            <ChangeValue
              type={change.change_type}
              oldValue={change.old_value}
              newValue={change.new_value}
            />
          ) : null}
        </div>
      )}
    </section>
  );
}

interface MatrixRow {
  label: string;
  renderA: ReactNode;
  renderB: ReactNode;
  numA?: number | null;
  numB?: number | null;
}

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

  const fromOptions = useMemo(
    () => (fromParam && !versions.includes(fromParam) ? [fromParam, ...versions] : versions),
    [versions, fromParam]
  );
  const toOptions = useMemo(
    () => (toParam && !versions.includes(toParam) ? [toParam, ...versions] : versions),
    [versions, toParam]
  );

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

  const matrixRows: MatrixRow[] = heroA && heroB
    ? [
        {
          label: 'Win rate',
          renderA: formatPercent(heroA.win_rate),
          renderB: formatPercent(heroB.win_rate),
          numA: heroA.win_rate,
          numB: heroB.win_rate,
        },
        {
          label: 'Pick rate',
          renderA: formatPercent(heroA.pick_rate),
          renderB: formatPercent(heroB.pick_rate),
          numA: heroA.pick_rate,
          numB: heroB.pick_rate,
        },
        {
          label: 'Ban rate',
          renderA: formatPercent(heroA.ban_rate),
          renderB: formatPercent(heroB.ban_rate),
          numA: heroA.ban_rate,
          numB: heroB.ban_rate,
        },
        {
          label: 'Tier',
          renderA: <TierBadge tier={heroA.tier} />,
          renderB: <TierBadge tier={heroB.tier} />,
        },
        {
          label: 'Role',
          renderA: heroA.roles.join(', ') || '—',
          renderB: heroB.roles.join(', ') || '—',
        },
        {
          label: 'Lane',
          renderA: heroA.lanes.join(', ') || '—',
          renderB: heroB.lanes.join(', ') || '—',
        },
        {
          label: 'Damage',
          renderA: heroA.damage_type ?? '—',
          renderB: heroB.damage_type ?? '—',
        },
        {
          label: 'Rilis',
          renderA: heroA.release_year ?? '—',
          renderB: heroB.release_year ?? '—',
        },
      ]
    : [];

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
            <HeroHeadCard hero={heroA} side="Hero A" tone="live" />
            <HeroHeadCard hero={heroB} side="Hero B" tone="gold" />
          </div>

          {!heroA || !heroB ? (
            <div className="bento bento--pad">
              <EmptyState
                title="Pilih dua hero untuk bermula"
                detail="Gunakan kotak carian di atas — kadar langsung, tier, dan hubungan counter akan dipaparkan dalam matriks perbandingan."
              />
            </div>
          ) : (
            <div className="bento bento--pad">
              <div className="cmp cmp-matrix">
                <div className="cmp-matrix__head">
                  <span className="cmp-matrix__side-a">{heroA.name}</span>
                  <span className="cmp-matrix__mid-head">Metrik</span>
                  <span className="cmp-matrix__side-b">{heroB.name}</span>
                </div>

                {matrixRows.map((row) => {
                  const hasNums =
                    typeof row.numA === 'number' &&
                    typeof row.numB === 'number' &&
                    Number.isFinite(row.numA) &&
                    Number.isFinite(row.numB);
                  const max = hasNums ? Math.max(row.numA!, row.numB!, 0.01) : 1;
                  const aWins = hasNums && row.numA! > row.numB!;
                  const bWins = hasNums && row.numB! > row.numA!;
                  return (
                    <div className="cmp__row cmp-matrix__row" key={row.label}>
                      <div className={`cmp-matrix__val-a${aWins ? ' cmp-matrix__val--win-a' : ''}`}>
                        {row.renderA}
                      </div>
                      <div className="cmp-matrix__center">
                        <span className="cmp-matrix__label">{row.label}</span>
                        {hasNums ? (
                          <div className="cmp-matrix__bars" aria-hidden="true">
                            <span className="cmp-matrix__bar-l">
                              <span
                                className="cmp-matrix__fill-a"
                                style={{ width: `${(Math.max(0, row.numA!) / max) * 100}%` }}
                              />
                            </span>
                            <span className="cmp-matrix__bar-r">
                              <span
                                className="cmp-matrix__fill-b"
                                style={{ width: `${(Math.max(0, row.numB!) / max) * 100}%` }}
                              />
                            </span>
                          </div>
                        ) : null}
                      </div>
                      <div className={`cmp-matrix__val-b${bWins ? ' cmp-matrix__val--win-b' : ''}`}>
                        {row.renderB}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="statcell mt-3">
                <span className="statcell__label">Selisih win rate ({heroA.name} − {heroB.name})</span>
                <span className="statcell__value">
                  <Delta value={wrDelta} suffix=" poin" />
                </span>
                <span className="statcell__hint">
                  Positif bermakna <strong className="text-live">{heroA.name}</strong> lebih tinggi daripada{' '}
                  <strong className="text-archive">{heroB.name}</strong>.
                </span>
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
              tone="live"
            />
            <LatestChangeCard
              label={heroB?.name ?? 'Hero B'}
              change={latestB}
              status={archiveStatus}
              error={archiveError}
              onRetry={reloadArchive}
              tone="gold"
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
                    className="mt-1 w-full"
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
                    className="mt-1 w-full"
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
                <div className="panel__head">
                  <h2 className="panel__title">
                    {heroTimeline.name} · {fromParam} → {toParam}
                  </h2>
                  <span className="panel__hint">{summary.total} perubahan</span>
                </div>

                {windowChanges.length === 0 ? (
                  <EmptyState
                    title="Tiada perubahan dalam julat ini"
                    detail={`${heroTimeline.name} tiada direkodkan berubah antara ${fromParam} dan ${toParam}.`}
                  />
                ) : (
                  <ul className="m-0 list-none p-0">
                    {windowChanges.map((change, index) => (
                      <li className="cmp__row" key={`${change.version}-${change.change_type}-${index}`}>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="tbl__version">{change.version || 'Tanpa versi'}</span>
                            <span className="statcell__hint mono">{change.date}</span>
                          </div>
                          <p className="mt-1 mb-1 whitespace-pre-line break-words text-xs text-body">
                            {change.detail}
                          </p>
                          {change.old_value || change.new_value ? (
                            <ChangeValue
                              type={change.change_type}
                              oldValue={change.old_value}
                              newValue={change.new_value}
                            />
                          ) : null}
                        </div>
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
