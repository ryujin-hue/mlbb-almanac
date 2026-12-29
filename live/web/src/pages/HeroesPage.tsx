/**
 * Senarai hero - /heroes
 *
 * Dua paparan (Kad / Jadual boleh-isih), filter padat (laci + pil lane),
 * dan setiap baris boleh dibuka ke detail hero.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import { FOCUS_SEARCH_EVENT } from '../components/shell';
import { Delta, EmptyState, Icon, PatchTag, Portrait, Sheet, TierBadge } from '../components/ui';
import { useAlmanac } from '../data/AlmanacContext';
import type { ArchiveIndex } from '../data/archive';
import { RANK_OPTIONS, SORT_OPTIONS, WINDOW_OPTIONS, selectHeroes, type SortKey } from '../data/store';
import { useHeroFilters, useMoverParams, type HeroFilterApi } from '../data/useHeroFilters';
import { formatPercent } from '../lib/format';
import { Link } from '../router';

interface Props {
  archive: ArchiveIndex | null;
}

export function HeroesPage({ archive }: Props) {
  const { heroes, deltas, status, advanceByHeroSlug } = useAlmanac();
  const meta = useHeroFilters();
  const mover = useMoverParams();
  const [filterOpen, setFilterOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focus = () => searchRef.current?.focus();
    window.addEventListener(FOCUS_SEARCH_EVENT, focus);
    return () => window.removeEventListener(FOCUS_SEARCH_EVENT, focus);
  }, []);

  const deltaMap = useMemo(() => {
    const map = new Map<string, NonNullable<typeof deltas>['deltas'][number]>();
    for (const delta of deltas?.deltas ?? []) map.set(delta.id, delta);
    return map;
  }, [deltas]);

  const archiveNotes = useMemo(() => {
    const map = new Map<string, { version: string; type: string; count: number }>();
    if (!archive) return map;
    for (const hero of heroes) {
      const key = hero.name.toLowerCase();
      const record = archive.heroByName.get(key);
      const changes = archive.heroChangesByHero.get(key) ?? [];
      const last = changes[changes.length - 1];
      if (!record && !last) continue;
      map.set(hero.id, {
        version: last?.version ?? record?.last_change_version ?? '',
        type: last?.change_type ?? record?.last_change_type ?? '',
        count: record?.change_count ?? changes.length,
      });
    }
    return map;
  }, [archive, heroes]);

  const archiveChanges = useMemo(() => {
    const map = new Map<string, number>();
    for (const hero of heroes) {
      const record = archive?.heroByName.get(hero.name.toLowerCase());
      if (record) map.set(hero.id, record.change_count);
    }
    return map;
  }, [archive, heroes]);

  const visible = useMemo(
    () =>
      selectHeroes({
        heroes,
        deltas: deltaMap,
        rank: meta.rank,
        query: meta.query,
        roles: meta.roles,
        lanes: meta.lanes,
        damageTypes: meta.damageTypes,
        sort: meta.sort,
        desc: meta.desc,
        threshold: 0.5,
        archiveChanges,
      }),
    [heroes, deltaMap, meta.rank, meta.query, meta.roles, meta.lanes, meta.damageTypes, meta.sort, meta.desc, archiveChanges]
  );

  const activeFilters = meta.roles.length + meta.lanes.length + meta.damageTypes.length;

  const sortHeader = (label: string, key: SortKey, numeric = false) => {
    const active = meta.sort === key;
    const ariaSort = active ? (meta.desc ? 'descending' : 'ascending') : 'none';
    return (
      <th className={numeric ? 'num' : undefined} aria-sort={ariaSort}>
        <button
          type="button"
          className={`tbl__sort${active ? ' tbl__sort--on' : ''}`}
          onClick={() => meta.setSort(key)}
        >
          {label}
          <span className="tbl__sort-arrow" aria-hidden="true">
            {active ? (meta.desc ? '↓' : '↑') : ''}
          </span>
        </button>
      </th>
    );
  };

  const latestPatch = archive?.core.patches[archive.core.patches.length - 1] ?? null;

  const summary = useMemo(() => {
    let rated = 0;
    let sPlus = 0;
    for (const hero of heroes) {
      if (hero.win_rate != null) rated++;
      if ((hero.tier ?? '').toUpperCase().startsWith('S+')) sPlus++;
    }
    return { total: heroes.length, rated, sPlus };
  }, [heroes]);

  if (status === 'loading' && heroes.length === 0) {
    return (
      <div className="page page--heroes">
        <div className="skel skel--masthead" aria-hidden="true" />
        <div className="toolbar" aria-hidden="true">
          <div className="skel skel--strip" />
        </div>
        <div className="herogrid" aria-hidden="true">
          {Array.from({ length: 15 }, (_, index) => (
            <div className="skel skel--hcard" key={index} />
          ))}
        </div>
        <p className="sr-only" role="status">
          Memuat dataset…
        </p>
      </div>
    );
  }

  return (
    <div className="page page--heroes">
      <section className="masthead" aria-label="Ringkasan almanak">
        <div className="masthead__lead">
          <div className="masthead__eyebrow">
            <span className="masthead__dot" aria-hidden="true" />
            <span>
              {latestPatch?.version ? `Patch ${latestPatch.version}` : 'Ensiklopedia Meta'}
            </span>
            <span className="masthead__sep" aria-hidden="true">/</span>
            <span>{summary.total} hero</span>
            {summary.sPlus > 0 ? (
              <>
                <span className="masthead__sep" aria-hidden="true">/</span>
                <span className="masthead__gold">{summary.sPlus} tier S+</span>
              </>
            ) : null}
          </div>
          <h1 className="masthead__title">Indeks Hero &amp; Meta</h1>
          <p className="masthead__sub">
            Kadar kemenangan, pick, ban, dan sejarah imbangan dalam satu jadual rujukan.
          </p>
        </div>
        <nav className="masthead__actions" aria-label="Akses pantas almanak">
          <Link to="/meta" className="btn btn--sm masthead__cta">
            Meta Snapshot
          </Link>
          <Link to="/patches" className="btn btn--sm masthead__cta masthead__cta--gold">
            Arkib Patch
          </Link>
          <Link to="/advance-server" className="btn btn--sm btn--ghost masthead__cta">
            Advance Server
          </Link>
        </nav>
      </section>

      <div className="toolbar">
        <div className="toolbar__row">
          <div className="toolbar__search">
            <Icon name="search" size={14} />
            <input
              ref={searchRef}
              type="search"
              value={meta.queryText}
              placeholder="Cari hero…"
              aria-label="Cari hero"
              onChange={(event) => meta.setQueryText(event.target.value)}
            />
          </div>

          <select
            value={meta.rank}
            aria-label="Rank"
            onChange={(event) => meta.setRank(event.target.value)}
          >
            {RANK_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          <select
            value={mover.window}
            aria-label="Periode"
            onChange={(event) => mover.setWindow(event.target.value)}
          >
            {WINDOW_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          <select
            value={meta.sort}
            aria-label="Urutkan"
            onChange={(event) => meta.setSort(event.target.value as SortKey)}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn--sm"
            onClick={() => meta.toggleDirection()}
            aria-label="Ubah arah pengurutan"
            title={meta.desc ? 'Turun' : 'Naik'}
          >
            {meta.desc ? '↓' : '↑'}
          </button>

          <button
            type="button"
            className="btn btn--sm toolbar__filter"
            onClick={() => setFilterOpen(true)}
            aria-label="Buka filter"
          >
            <Icon name="filter" size={13} />
            Filter
            {activeFilters > 0 ? <span className="btn__badge">{activeFilters}</span> : null}
          </button>

          <div className="toggle" role="group" aria-label="Paparan">
            <button
              type="button"
              className={`toggle__btn${meta.view === 'cards' ? ' toggle__btn--on' : ''}`}
              onClick={() => meta.setView('cards')}
            >
              Kad
            </button>
            <button
              type="button"
              className={`toggle__btn${meta.view === 'table' ? ' toggle__btn--on' : ''}`}
              onClick={() => meta.setView('table')}
            >
              Jadual
            </button>
          </div>
        </div>

        <div className="toolbar__row toolbar__scroll">
          <QuickPills meta={meta} />
          <span className="toolbar__count">{visible.length} hero</span>
        </div>

        {activeFilters > 0 ? (
          <div className="toolbar__active" aria-label="Filter aktif">
            {meta.roles.map((role) => (
              <button
                key={`role-${role}`}
                type="button"
                className="chip"
                aria-pressed="true"
                onClick={() => meta.toggleRole(role)}
              >
                {role}
                <Icon name="close" size={11} />
              </button>
            ))}
            {meta.lanes.map((lane) => (
              <button
                key={`lane-${lane}`}
                type="button"
                className="chip"
                aria-pressed="true"
                onClick={() => meta.toggleLane(lane)}
              >
                {lane}
                <Icon name="close" size={11} />
              </button>
            ))}
            {meta.damageTypes.map((dmg) => (
              <button
                key={`dmg-${dmg}`}
                type="button"
                className="chip"
                aria-pressed="true"
                onClick={() => meta.toggleDamageType(dmg)}
              >
                {dmg}
                <Icon name="close" size={11} />
              </button>
            ))}
            <button type="button" className="btn btn--sm btn--ghost" onClick={() => meta.clearFilters()}>
              Reset
            </button>
          </div>
        ) : null}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title="Tiada hero yang sepadan"
          detail="Cuba longgarkan filter rank, role, lane, atau carian."
          actionLabel="Reset filter"
          onAction={() => meta.clearFilters()}
        />
      ) : meta.view === 'cards' ? (
        <div className="herogrid">
          {visible.map((hero) => {
            const note = archiveNotes.get(hero.id);
            const heroSlug = hero.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
            const advChanges = advanceByHeroSlug.get(hero.id) ?? advanceByHeroSlug.get(heroSlug);
            const advTop = advChanges?.[0];
            return (
              <article className="hcard" key={hero.id}>
                <Link to={`/heroes/${hero.id}`} className="hcard__link">
                  <div className="hcard__top">
                    <Portrait
                      name={hero.name}
                      iconUrl={hero.icon_url}
                      portraitUrl={hero.portrait_url}
                      roles={hero.roles}
                      size={38}
                    />
                    <div className="hcard__id">
                      <div className="hcard__name">
                        <span>{hero.name}</span>
                        <TierBadge tier={hero.tier} />
                      </div>
                      <div className="hcard__meta">
                        {hero.roles.slice(0, 2).join(' · ') || '—'}
                        {hero.damage_type ? ` · ${hero.damage_type}` : ''}
                      </div>
                    </div>
                    <Delta value={hero.delta?.tier_score_delta ?? null} />
                  </div>

                  <div className="hcard__rates">
                    <div className="metric">
                      <div className="metric__k">WR</div>
                      <div className="metric__v">{formatPercent(hero.win_rate)}</div>
                    </div>
                    <div className="metric">
                      <div className="metric__k">PR</div>
                      <div className="metric__v">{formatPercent(hero.pick_rate)}</div>
                    </div>
                    <div className="metric">
                      <div className="metric__k">BR</div>
                      <div className="metric__v">{formatPercent(hero.ban_rate)}</div>
                    </div>
                  </div>

                  <div className="hcard__arch">
                    {note && (note.version || note.type) ? (
                      <>
                        <PatchTag type={note.type} />
                        <span className="hcard__arch-v">{note.version}</span>
                        {note.count > 1 ? <span className="hcard__arch-n">{note.count}×</span> : null}
                      </>
                    ) : (
                      <span className="hcard__arch-v muted">Tiada nota patch</span>
                    )}
                    {advTop ? (
                      <span
                        className="adv-mini"
                        title={`Perubahan Advance Server (${advTop.category})`}
                      >
                        ADV · {advTop.category}
                      </span>
                    ) : null}
                  </div>
                </Link>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="tablewrap">
          <table className="tbl">
            <thead>
              <tr>
                {sortHeader('Hero', 'name')}
                {sortHeader('Tier', 'tier_score')}
                {sortHeader('WR', 'win_rate', true)}
                {sortHeader('PR', 'pick_rate', true)}
                {sortHeader('BR', 'ban_rate', true)}
                <th className="num">Delta</th>
                {sortHeader('Perubahan terakhir', 'patch_changes')}
                <th>Role</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((hero) => {
                const note = archiveNotes.get(hero.id);
                const heroSlug = hero.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
                const advChanges = advanceByHeroSlug.get(hero.id) ?? advanceByHeroSlug.get(heroSlug);
                const advTop = advChanges?.[0];
                return (
                  <tr key={hero.id}>
                    <td>
                      <Link to={`/heroes/${hero.id}`} className="tbl__hero">
                        <Portrait
                          name={hero.name}
                          iconUrl={hero.icon_url}
                          portraitUrl={hero.portrait_url}
                          roles={hero.roles}
                          size={26}
                        />
                        <span>{hero.name}</span>
                        {advTop ? (
                          <span className="adv-mini" title={`Advance Server (${advTop.category})`}>
                            ADV
                          </span>
                        ) : null}
                      </Link>
                    </td>
                    <td>
                      <TierBadge tier={hero.tier} />
                    </td>
                    <td className="num">{formatPercent(hero.win_rate)}</td>
                    <td className="num">{formatPercent(hero.pick_rate)}</td>
                    <td className="num">{formatPercent(hero.ban_rate)}</td>
                    <td className="num">
                      <Delta value={hero.delta?.tier_score_delta ?? null} />
                    </td>
                    <td>
                      {note && (note.version || note.type) ? (
                        <Link to={`/patches/${encodeURIComponent(note.version)}`} className="tbl__patch">
                          <PatchTag type={note.type} />
                          <span>{note.version}</span>
                        </Link>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td className="muted">{hero.roles.join(', ') || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <FilterDrawer open={filterOpen} onClose={() => setFilterOpen(false)} heroes={heroes} />
    </div>
  );
}

function FilterDrawer({
  open,
  onClose,
  heroes,
}: {
  open: boolean;
  onClose: () => void;
  heroes: { roles: string[]; lanes: string[]; damage_type: string | null }[];
}) {
  const meta = useHeroFilters();

  const roles = useMemo(() => {
    const set = new Set<string>();
    for (const hero of heroes) for (const role of hero.roles) set.add(role);
    return [...set].sort();
  }, [heroes]);

  const lanes = useMemo(() => {
    const set = new Set<string>();
    for (const hero of heroes) for (const lane of hero.lanes) set.add(lane);
    return [...set].sort();
  }, [heroes]);

  const damageTypes = useMemo(() => {
    const set = new Set<string>();
    for (const hero of heroes) if (hero.damage_type) set.add(hero.damage_type);
    return [...set].sort();
  }, [heroes]);

  return (
    <Sheet open={open} onClose={onClose} title="Filter Hero" side="right">
      <FilterGroup label="Role" options={roles} selected={meta.roles} onToggle={meta.toggleRole} />
      <FilterGroup label="Lane" options={lanes} selected={meta.lanes} onToggle={meta.toggleLane} />
      <FilterGroup
        label="Tipe damage"
        options={damageTypes}
        selected={meta.damageTypes}
        onToggle={meta.toggleDamageType}
      />
      <div className="sheet__actions">
        <button type="button" className="btn btn--sm" onClick={() => meta.clearFilters()}>
          Reset
        </button>
        <button type="button" className="btn btn--sm btn--primary" onClick={onClose}>
          Terapkan
        </button>
      </div>
    </Sheet>
  );
}

function FilterGroup({
  label,
  options,
  selected,
  onToggle,
}: {
  label: string;
  options: string[];
  selected: string[];
  onToggle: (value: string) => void;
}) {
  if (options.length === 0) return null;
  return (
    <div className="filtergroup">
      <div className="filtergroup__label">{label}</div>
      <div className="chips">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            className="chip"
            aria-pressed={selected.includes(option)}
            onClick={() => onToggle(option)}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Baris cip pintasan - filter pantas tanpa membuka drawer. */
function QuickPills({ meta }: { meta: HeroFilterApi }) {
  const noFilters =
    meta.roles.length === 0 &&
    meta.lanes.length === 0 &&
    meta.damageTypes.length === 0 &&
    meta.query === '';

  const lanes = ['Jungle', 'Gold', 'Mid', 'Roam', 'Exp'];
  const metaOn = noFilters && meta.sort === 'tier_score' && meta.desc;

  return (
    <div className="pillrow" role="group" aria-label="Filter pantas">
      <button
        type="button"
        className={`pillchip${noFilters && !metaOn ? ' pillchip--on' : ''}`}
        aria-pressed={noFilters && !metaOn}
        onClick={() => meta.clearFilters()}
      >
        Semua
      </button>
      <button
        type="button"
        className={`pillchip pillchip--gold${metaOn ? ' pillchip--on' : ''}`}
        aria-pressed={metaOn}
        onClick={() => {
          meta.clearFilters();
          if (meta.sort !== 'tier_score') meta.setSort('tier_score');
          else if (!meta.desc) meta.toggleDirection();
        }}
      >
        Meta S+
      </button>
      {lanes.map((lane) => {
        const on = meta.lanes.length === 1 && meta.lanes[0] === lane;
        return (
          <button
            key={lane}
            type="button"
            className={`pillchip${on ? ' pillchip--on' : ''}`}
            aria-pressed={on}
            onClick={() => meta.setLane(on ? null : lane)}
          >
            {lane}
          </button>
        );
      })}
    </div>
  );
}
