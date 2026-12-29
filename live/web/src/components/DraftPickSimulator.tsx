/**
 * Draft Pick Simulator 5v5.
 *
 * Susunan e-sukan padat:
 *   - Bar fasa atas dengan 20 penunjuk langkah (Ban 1 -> Pick 1 -> Ban 2 -> Pick 2)
 *   - Tiga lajur pada desktop (Pasukan Biru | Pool Hero | Pasukan Merah)
 *   - Pada mudah alih: dua lajur ringkas Biru/Merah di atas supaya 5 pick + 5 ban
 *     sentiasa jelas kelihatan ketika memilih dari pool
 */
import { useEffect, useMemo, useState } from 'react';

import { useAlmanac } from '../data/AlmanacContext';
import { API, fetchJson, type CounterEdge, type CountersResponse } from '../data/client';
import { useDraftState } from '../data/useDraftState';
import {
  DRAFT_STEPS,
  PHASE_LABEL,
  TEAM_LABEL,
  analyzeTeam,
  currentStep,
  emptyDraft,
  filterFacets,
  isHeroAvailable,
  lockHero,
  matchesFilter,
  sortHeroesForPool,
  undoStep,
  type DraftHero,
  type DraftState,
  type DraftTeam,
  type HeroFilter,
} from '../lib/draft';
import { Icon, SafeImg, TierBadge } from './ui';

function toDraftHero(hero: {
  id: string;
  name: string;
  roles: string[];
  lanes: string[];
  damage_type: string | null;
  tier: string | null;
  win_rate: number | null;
  pick_rate: number | null;
  ban_rate: number | null;
  portrait_url: string | null;
}): DraftHero {
  return {
    id: hero.id,
    name: hero.name,
    roles: hero.roles ?? [],
    lanes: hero.lanes ?? [],
    damageType: hero.damage_type ?? null,
    tier: hero.tier ?? null,
    winRate: hero.win_rate ?? null,
    pickRate: hero.pick_rate ?? null,
    banRate: hero.ban_rate ?? null,
    portraitUrl: hero.portrait_url ?? null,
  };
}

function percent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(1)}%`;
}

interface TeamColumnProps {
  team: DraftTeam;
  state: DraftState;
  heroes: Map<string, DraftHero>;
  analysis: ReturnType<typeof analyzeTeam>;
  activeStep: ReturnType<typeof currentStep>;
}

function TeamColumn({ team, state, heroes, analysis, activeStep }: TeamColumnProps) {
  const picks = state.picks[team].map((id) => heroes.get(id)).filter(Boolean) as DraftHero[];
  const bans = state.bans[team];
  const active = activeStep?.team === team;
  const accent = team === 'blue' ? '#00E5FF' : '#FF5C6C';
  const nextPickIdx = active && activeStep?.kind === 'pick' ? picks.length : -1;
  const nextBanIdx = active && activeStep?.kind === 'ban' ? bans.length : -1;

  return (
    <section
      aria-label={TEAM_LABEL[team]}
      className="min-w-0 rounded-md border bg-surface p-3"
      style={{
        borderColor: active ? accent : '#222C42',
        borderTopWidth: 2,
        borderTopColor: accent,
      }}
    >
      <header className="mb-2.5 flex items-center justify-between gap-2 border-b border-line pb-2">
        <h3 className="m-0 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ink">
          <span
            aria-hidden="true"
            className="inline-block h-2.5 w-2.5 rounded-xs"
            style={{ background: accent }}
          />
          {TEAM_LABEL[team]}
        </h3>
        <span className="font-mono text-[11px] text-silver-dim">
          {picks.length}/5 P · {bans.length}/5 B
        </span>
      </header>

      {/* 5 slot pick bernombor */}
      <div className="mb-2.5">
        <div className="mb-1 flex items-center justify-between">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
            Picks (5)
          </span>
          {active && activeStep?.kind === 'pick' ? (
            <span className="font-mono text-[10px] font-bold" style={{ color: accent }}>
              GILIRAN PICK
            </span>
          ) : null}
        </div>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {Array.from({ length: 5 }, (_, index) => {
            const hero = picks[index];
            const isNext = index === nextPickIdx;
            return (
              <li
                key={`${team}-pick-${index}`}
                className="flex min-h-11 items-center gap-2 rounded-sm border bg-bg px-2 py-1"
                style={{
                  borderColor: isNext ? accent : hero ? '#2F3C57' : '#222C42',
                  borderStyle: isNext && !hero ? 'dashed' : 'solid',
                }}
              >
                <span className="font-mono text-[10px] font-bold text-muted">P{index + 1}</span>
                {hero ? (
                  <SafeImg
                    src={hero.portraitUrl}
                    width={28}
                    height={28}
                    className="h-7 w-7 shrink-0 rounded-sm border border-line object-cover"
                    fallbackText={hero.name.slice(0, 1).toUpperCase()}
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-sm border border-line bg-surface2 font-mono text-[10px] text-muted"
                  >
                    —
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-ink">
                    {hero ? hero.name : <span className="font-normal text-muted">Slot kosong</span>}
                  </div>
                  {hero ? (
                    <div className="truncate text-[10px] text-muted">
                      {hero.roles.slice(0, 2).join(' · ') || '—'}
                      {hero.damageType ? ` · ${hero.damageType}` : ''}
                    </div>
                  ) : null}
                </div>
                {hero ? <TierBadge tier={hero.tier} /> : null}
              </li>
            );
          })}
        </ul>
      </div>

      {/* 5 slot ban tersusun */}
      <div className="mb-2.5">
        <div className="mb-1 flex items-center justify-between">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
            Bans (5)
          </span>
          {active && activeStep?.kind === 'ban' ? (
            <span className="font-mono text-[10px] font-bold text-archive">GILIRAN BAN</span>
          ) : null}
        </div>
        <div className="grid grid-cols-5 gap-1">
          {Array.from({ length: 5 }, (_, index) => {
            const banId = bans[index];
            const hero = banId ? heroes.get(banId) : undefined;
            const isNext = index === nextBanIdx;
            return (
              <div
                key={`${team}-ban-${index}`}
                title={hero ? `${hero.name} di-ban` : `Slot ban B${index + 1} kosong`}
                className={`draft-ban-slot${isNext ? ' draft-ban-slot--active' : ''}`}
              >
                <span className="draft-ban-slot__code">B{index + 1}</span>
                {hero ? (
                  <SafeImg
                    src={hero.portraitUrl}
                    width={22}
                    height={22}
                    className="h-5 w-5 rounded-xs object-cover opacity-55 grayscale"
                    fallbackText={hero.name.slice(0, 1).toUpperCase()}
                  />
                ) : null}
                <span className="draft-ban-slot__name">{hero ? hero.name : '—'}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Amaran komposisi */}
      {analysis.warnings.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1.5 border-t border-line pt-2 p-0">
          {analysis.warnings.map((warning) => {
            const critical = warning.severity >= 0.8;
            return (
              <li
                key={warning.kind + warning.message}
                className={`warn${critical ? ' warn--critical' : ''}`}
                style={{ padding: '7px 9px', fontSize: '0.7rem' }}
              >
                <Icon name="warning" size={13} className="warn__icon" />
                <span>{warning.message}</span>
              </li>
            );
          })}
        </ul>
      ) : picks.length > 0 ? (
        <div className="mt-2 border-t border-line pt-2 text-[11px] text-rise">
          Tiada amaran komposisi buat masa ini.
        </div>
      ) : null}

      {/* Cadangan counter */}
      {analysis.counterSuggestions.length > 0 ? (
        <div className="mt-2 border-t border-line pt-2">
          <p className="m-0 mb-1 font-mono text-[10px] font-bold uppercase tracking-wider text-silver-dim">
            Counter cadangan
          </p>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {analysis.counterSuggestions.map((suggestion) => (
              <li
                key={`${suggestion.with.id}-${suggestion.against.id}`}
                className="flex items-center justify-between gap-2 text-[11px] text-muted"
              >
                <span className="truncate">
                  <strong className="text-ink">{suggestion.with.name}</strong> vs{' '}
                  {suggestion.against.name}
                </span>
                {suggestion.advantage ? (
                  <span className="font-mono text-[10px] font-bold text-rise">
                    +{suggestion.advantage.toFixed(1)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

export function DraftPickSimulator() {
  const { heroes: slimHeroes } = useAlmanac();
  const [state, write] = useDraftState();
  const [counters, setCounters] = useState<CounterEdge[]>([]);
  const [filter, setFilter] = useState<HeroFilter>({
    query: '',
    role: null,
    lane: null,
    damageType: null,
  });
  const [searchText, setSearchText] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    fetchJson<CountersResponse>(API.counters(), { signal: controller.signal })
      .then((data) => {
        if (!cancelled && data.available) setCounters(data.edges);
      })
      .catch(() => {
        if (!cancelled) setCounters([]);
      });
    return () => controller.abort();
  }, []);

  const pool = useMemo(
    () => slimHeroes.map((hero) => toDraftHero(hero as Parameters<typeof toDraftHero>[0])),
    [slimHeroes]
  );

  const heroesById = useMemo(() => {
    const map = new Map<string, DraftHero>();
    for (const hero of pool) map.set(hero.id, hero);
    return map;
  }, [pool]);

  const facets = useMemo(() => filterFacets(pool), [pool]);

  const visiblePool = useMemo(() => {
    const active = { ...filter, query: searchText };
    return sortHeroesForPool(pool.filter((hero) => matchesFilter(hero, active)));
  }, [pool, filter, searchText]);

  const step = currentStep(state);
  const usedCount =
    state.bans.blue.length +
    state.bans.red.length +
    state.picks.blue.length +
    state.picks.red.length;

  const bluePicks = state.picks.blue.map((id) => heroesById.get(id)).filter(Boolean) as DraftHero[];
  const redPicks = state.picks.red.map((id) => heroesById.get(id)).filter(Boolean) as DraftHero[];
  const blueAnalysis = analyzeTeam(bluePicks, redPicks, counters);
  const redAnalysis = analyzeTeam(redPicks, bluePicks, counters);

  const selectedHero = state.selected ? heroesById.get(state.selected) : undefined;

  const toggleFilter = (key: 'role' | 'lane' | 'damageType', value: string) => {
    setFilter((previous) => ({
      ...previous,
      [key]: previous[key] === value ? null : value,
    }));
  };

  const select = (hero: DraftHero) => {
    if (!isHeroAvailable(state, hero.id)) return;
    write({ ...state, selected: hero.id });
  };

  const confirm = () => {
    if (!state.selected) return;
    write(lockHero(state, state.selected, heroesById.get(state.selected)));
  };

  const undo = () => write(undoStep(state));
  const reset = () => write(emptyDraft());

  const filterButton = (
    label: string,
    value: string | null,
    activeValue: string | null,
    onToggle: () => void
  ) => (
    <button
      key={label + value}
      type="button"
      aria-pressed={activeValue === value}
      onClick={onToggle}
      className="chip"
    >
      {label}
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      {/* Bar fasa atas + 20 penunjuk langkah */}
      <div className="draft-phasebar">
        <div className="flex items-center gap-2">
          <span
            className="inline-block h-2.5 w-2.5 rounded-xs"
            style={{
              background: !step
                ? '#3DDC97'
                : step.team === 'blue'
                  ? '#00E5FF'
                  : '#FF5C6C',
            }}
            aria-hidden="true"
          />
          <span className="font-mono text-xs font-bold text-ink">
            {step ? `${PHASE_LABEL[step.phase]} · ${TEAM_LABEL[step.team]}` : 'Draf selesai (20/20)'}
          </span>
        </div>
        <span className="font-mono text-[11px] text-muted">
          Langkah {Math.min(usedCount + 1, DRAFT_STEPS.length)} / {DRAFT_STEPS.length}
        </span>
        <div className="draft-pips" aria-hidden="true">
          {DRAFT_STEPS.map((draftStep, index) => {
            const done = index < usedCount;
            const cur = index === usedCount;
            const cls = [
              'draft-pip',
              done ? (draftStep.team === 'blue' ? 'draft-pip--blue' : 'draft-pip--red') : '',
              cur ? 'draft-pip--cur' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return <span key={index} className={cls} />;
          })}
        </div>
      </div>

      {/* Papan draf 3 lajur desktop */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_minmax(0,1fr)]">
        <TeamColumn
          team="blue"
          state={state}
          heroes={heroesById}
          analysis={blueAnalysis}
          activeStep={step}
        />

        {/* Pool Hero */}
        <section
          aria-label="Pool hero"
          className="order-3 min-w-0 rounded-md border border-line bg-surface p-3 lg:order-none"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="m-0 font-mono text-xs font-bold uppercase tracking-wider text-ink">
              Pool Hero
            </h3>
            <span className="font-mono text-[11px] text-silver-dim">{visiblePool.length} hero</span>
          </div>

          <div className="toolbar__search mb-2">
            <Icon name="search" size={14} />
            <input
              type="search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Cari hero…"
              aria-label="Cari hero"
              className="w-full"
            />
          </div>

          <div className="mb-2.5 flex flex-wrap gap-1">
            {facets.roles.map((role) =>
              filterButton(role, role, filter.role, () => toggleFilter('role', role))
            )}
            {facets.lanes.map((lane) =>
              filterButton(lane, lane, filter.lane, () => toggleFilter('lane', lane))
            )}
            {facets.damageTypes.map((damage) =>
              filterButton(damage, damage, filter.damageType, () =>
                toggleFilter('damageType', damage)
              )
            )}
          </div>

          <div className="draft-pool-list grid max-h-[500px] grid-cols-3 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-4 lg:grid-cols-5">
            {visiblePool.map((hero) => {
              const available = isHeroAvailable(state, hero.id);
              const isSelected = state.selected === hero.id;
              return (
                <button
                  key={hero.id}
                  type="button"
                  disabled={!available}
                  onClick={() => select(hero)}
                  className="flex min-h-14 cursor-pointer flex-col items-center gap-1 rounded-sm border p-1.5 text-[10px] transition-colors disabled:cursor-not-allowed disabled:opacity-30"
                  style={{
                    borderColor: isSelected ? '#00E5FF' : '#222C42',
                    background: isSelected ? 'rgba(0,229,255,0.1)' : '#0E1422',
                  }}
                  title={
                    available
                      ? `${hero.name} · ${hero.roles.join(', ')} · WR ${percent(hero.winRate)}`
                      : `${hero.name} sudah diambil`
                  }
                >
                  <SafeImg
                    src={hero.portraitUrl}
                    width={34}
                    height={34}
                    className="h-8 w-8 rounded-sm border border-line object-cover"
                    fallbackText={hero.name.slice(0, 1).toUpperCase()}
                  />
                  <span className="w-full truncate text-center font-semibold text-ink">
                    {hero.name}
                  </span>
                </button>
              );
            })}
            {visiblePool.length === 0 ? (
              <div className="col-span-full py-6 text-center">
                <p className="m-0 mb-2 text-xs text-muted">Tiada hero sepadan dengan penapis.</p>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => {
                    setSearchText('');
                    setFilter({ query: '', role: null, lane: null, damageType: null });
                  }}
                >
                  Reset penapis
                </button>
              </div>
            ) : null}
          </div>
        </section>

        <TeamColumn
          team="red"
          state={state}
          heroes={heroesById}
          analysis={redAnalysis}
          activeStep={step}
        />
      </div>

      {/* Bar kawalan bawah */}
      <div className="sticky bottom-[calc(var(--dock-h)+var(--safe-b))] z-20 rounded-md border border-line-soft bg-bg p-2.5 lg:bottom-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-sm border border-line bg-surface px-2.5 py-1.5 font-mono text-[11px] font-semibold text-ink">
            {step ? (
              <>
                {PHASE_LABEL[step.phase]} · giliran {TEAM_LABEL[step.team]}
              </>
            ) : (
              'Draf selesai'
            )}
          </span>

          <button
            type="button"
            onClick={confirm}
            disabled={!state.selected}
            className="btn btn--primary"
          >
            Lock Hero
            {selectedHero ? ` · ${selectedHero.name}` : ''}
          </button>

          <button type="button" onClick={undo} className="btn">
            Undo
          </button>

          <button type="button" onClick={reset} className="btn btn--ghost">
            Reset Draft
          </button>

          {selectedHero ? (
            <span className="ml-auto font-mono text-[11px] text-silver-dim">
              {selectedHero.roles.join(' · ') || '—'} · WR {percent(selectedHero.winRate)}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
