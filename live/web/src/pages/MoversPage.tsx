/**
 * Movers - /movers
 *
 * Dua lajur padat: naik | turun, dilengkapi jalur KPI ringkasan dan
 * potret hero supaya perubahan harian mudah diimbas.
 */
import { useMemo } from 'react';

import { Delta, EmptyState, Portrait, Stat, TierBadge } from '../components/ui';
import { useAlmanac } from '../data/AlmanacContext';
import { WINDOW_OPTIONS } from '../data/store';
import { useMoverParams } from '../data/useHeroFilters';
import { formatPercent } from '../lib/format';
import { Link } from '../router';

export function MoversPage() {
  const { deltas, heroes, status } = useAlmanac();
  const meta = useMoverParams();

  const heroById = useMemo(() => new Map(heroes.map((hero) => [hero.id, hero])), [heroes]);

  const groups = useMemo(() => {
    const all = deltas?.deltas ?? [];
    const threshold = meta.threshold;
    const rising = all
      .filter((delta) => (delta.tier_score_delta ?? 0) >= threshold)
      .sort((a, b) => (b.tier_score_delta ?? 0) - (a.tier_score_delta ?? 0));
    const falling = all
      .filter((delta) => (delta.tier_score_delta ?? 0) <= -threshold)
      .sort((a, b) => (a.tier_score_delta ?? 0) - (b.tier_score_delta ?? 0));
    const steady = all.filter((delta) => {
      const value = delta.tier_score_delta ?? 0;
      return value > -threshold && value < threshold;
    }).length;
    const fresh = all.filter((delta) => delta.trend === 'new').length;
    return { rising, falling, steady, fresh };
  }, [deltas, meta.threshold]);

  return (
    <div className="page page--movers">
      <header className="pagehead">
        <div className="pagehead__text">
          <h1 className="pagehead__title">Meta Movers</h1>
          <p className="pagehead__sub">
            Perubahan skor tier dan kadar kemenangan merentas snapshot harian mengikut ambang delta.
          </p>
        </div>
      </header>

      <div className="kpirow">
        <Stat label="Naik" value={groups.rising.length} note={`≥ +${meta.threshold.toFixed(1)} poin`} accent="rise" bordered />
        <Stat label="Turun" value={groups.falling.length} note={`≤ -${meta.threshold.toFixed(1)} poin`} accent="fall" bordered />
        <Stat label="Stabil" value={groups.steady} note="dalam julat ambang" bordered />
        <Stat label="Baru" value={groups.fresh} note={`tempoh ${meta.window}`} accent="live" bordered />
      </div>

      <div className="toolbar toolbar--flat">
        <div className="toolbar__row">
          <div className="toolbar__controls">
            <label className="ctl">
              <span className="ctl__label">Periode</span>
              <select
                value={meta.window}
                onChange={(event) => meta.setWindow(event.target.value)}
                aria-label="Periode"
              >
                {WINDOW_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="ctl">
              <span className="ctl__label">Ambang</span>
              <input
                type="number"
                min="0"
                max="5"
                step="0.1"
                value={meta.threshold}
                onChange={(event) => meta.setThreshold(Number(event.target.value) || 0)}
                aria-label="Ambang delta"
              />
            </label>
          </div>

          <div className="counts">
            <span className="counts__item counts__item--up">{groups.rising.length} naik</span>
            <span className="counts__item counts__item--down">{groups.falling.length} turun</span>
            <span className="counts__item">{groups.steady} stabil</span>
            {groups.fresh > 0 ? <span className="counts__item">{groups.fresh} baru</span> : null}
          </div>
        </div>
      </div>

      {status === 'loading' && !deltas ? (
        <div className="movers" aria-hidden="true">
          <div className="skel skel--panel" />
          <div className="skel skel--panel" />
          <p className="sr-only" role="status">
            Memuat data movers…
          </p>
        </div>
      ) : !deltas ? (
        <EmptyState title="Data unavailable" detail="Snapshot perbandingan belum tersedia." />
      ) : deltas.available === false ? (
        <EmptyState
          title="Data unavailable"
          detail={deltas.message ?? 'Belum ada snapshot perbandingan.'}
        />
      ) : (
        <div className="movers">
          <section className="movercol movercol--up">
            <div className="movercol__head">
              <h2 className="movercol__title movercol__title--up">Naik</h2>
              <span className="movercol__count">{groups.rising.length} hero</span>
            </div>
            {groups.rising.length === 0 ? (
              <div className="state">Tiada hero melewati ambang.</div>
            ) : (
              <ul className="moverlist">
                {groups.rising.map((delta, index) => {
                  const hero = heroById.get(delta.id);
                  return (
                    <li className="moverrow" key={delta.id}>
                      <span className="moverrow__rank">{index + 1}</span>
                      <Link to={`/heroes/${delta.id}`} className="moverrow__hero">
                        <Portrait
                          name={delta.name}
                          iconUrl={hero?.icon_url}
                          portraitUrl={hero?.portrait_url}
                          roles={hero?.roles}
                          size={28}
                        />
                        <span className="moverrow__id">
                          <span className="moverrow__name">{delta.name}</span>
                          <span className="moverrow__role">
                            {hero?.roles.slice(0, 2).join(' · ') || '—'}
                          </span>
                        </span>
                      </Link>
                      <TierBadge tier={delta.tier} />
                      <span className="moverrow__rate">{formatPercent(delta.win_rate)}</span>
                      <Delta value={delta.tier_score_delta} />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="movercol movercol--down">
            <div className="movercol__head">
              <h2 className="movercol__title movercol__title--down">Turun</h2>
              <span className="movercol__count">{groups.falling.length} hero</span>
            </div>
            {groups.falling.length === 0 ? (
              <div className="state">Tiada hero melewati ambang.</div>
            ) : (
              <ul className="moverlist">
                {groups.falling.map((delta, index) => {
                  const hero = heroById.get(delta.id);
                  return (
                    <li className="moverrow" key={delta.id}>
                      <span className="moverrow__rank">{index + 1}</span>
                      <Link to={`/heroes/${delta.id}`} className="moverrow__hero">
                        <Portrait
                          name={delta.name}
                          iconUrl={hero?.icon_url}
                          portraitUrl={hero?.portrait_url}
                          roles={hero?.roles}
                          size={28}
                        />
                        <span className="moverrow__id">
                          <span className="moverrow__name">{delta.name}</span>
                          <span className="moverrow__role">
                            {hero?.roles.slice(0, 2).join(' · ') || '—'}
                          </span>
                        </span>
                      </Link>
                      <TierBadge tier={delta.tier} />
                      <span className="moverrow__rate">{formatPercent(delta.win_rate)}</span>
                      <Delta value={delta.tier_score_delta} />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
