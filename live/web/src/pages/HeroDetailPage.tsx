/**
 * Detail hero - /heroes/:id
 *
 * Tiga tab:
 *   Overview         - KPI live, rate ikut rank, info & kemahiran
 *   Balance history  - rekod perubahan arkib dengan perbezaan lama/baharu semantik
 *   Patch vs meta    - carta garis masa tren live vs peristiwa patch
 */
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';

import {
  ChangeValue,
  Delta,
  EmptyState,
  ErrorState,
  PatchTag,
  Portrait,
  SafeImg,
  TierBadge,
  UnverifiedTag,
  normalizePatchType,
} from '../components/ui';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ShareCard } from '../components/ShareCard';
import {
  API,
  fetchJson,
  type HeroDetailResponse,
  type HeroTrendResponse,
} from '../data/client';
import { useAlmanac } from '../data/AlmanacContext';
import type { ArchiveIndex } from '../data/archive';
import { formatDateTime, formatPercent } from '../lib/format';
import { normalizePatchHistory, normalizeTrend } from '../lib/heroTrend';
import { isUnverified } from '@shared/heroKey';
import { Link, navigate } from '../router';

interface Props {
  heroId: string;
  archive: ArchiveIndex | null;
  archiveStatus?: 'loading' | 'ready' | 'error';
  archiveError?: string | null;
  reloadArchive?: () => void;
}

type Tab = 'overview' | 'balance' | 'correlation';

const HeroMetaCorrelationChart = lazy(() =>
  import('../components/HeroMetaCorrelationChart').then((module) => ({
    default: module.HeroMetaCorrelationChart,
  }))
);

interface DetailHero {
  id: string;
  name: string;
  title: string | null;
  roles: string[];
  lanes: string[];
  speciality: string[];
  damage_type: string | null;
  attack_type: string | null;
  portrait_url: string | null;
  icon_url: string | null;
  release_year: number | null;
  difficulty: number | null;
  price: number | null;
  skills: { id: string; name: string; type: string; label: string | null; description: string | null; icon_url: string | null }[];
  stats: {
    tier: string | null;
    win_rate: number | null;
    pick_rate: number | null;
    ban_rate: number | null;
    rank_scope: string | null;
    rates_by_rank: Record<string, { win_rate: number | null; pick_rate: number | null; ban_rate: number | null; tier: string | null }> | null;
  } | null;
}

function rowToneClass(rawType: string): string {
  const kind = normalizePatchType(rawType);
  if (kind === 'BUFF') return 'tbl__row--buff';
  if (kind === 'NERF') return 'tbl__row--nerf';
  if (kind === 'REWORK') return 'tbl__row--rework';
  if (kind === 'NEW') return 'tbl__row--new';
  return '';
}

export function HeroDetailPage({
  heroId,
  archive,
  archiveStatus = 'ready',
  archiveError,
  reloadArchive,
}: Props) {
  const { heroes, deltas, advanceByHeroSlug, advanceServer } = useAlmanac();
  const [detail, setDetail] = useState<HeroDetailResponse | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [trend, setTrend] = useState<HeroTrendResponse | null>(null);
  const [trendStatus, setTrendStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [trendError, setTrendError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setStatus('loading');
    setDetail(null);

    fetchJson<HeroDetailResponse>(API.heroDetail(heroId), { signal: controller.signal })
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        setStatus('error');
      });

    return () => controller.abort();
  }, [heroId]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    setTrendStatus('loading');
    setTrendError(null);

    fetchJson<HeroTrendResponse>(API.heroTrend(heroId, 30), { signal: controller.signal })
      .then((data) => {
        if (cancelled) return;
        setTrend(data);
        setTrendStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setTrendError(err instanceof Error ? err.message : String(err));
        setTrendStatus('error');
      });

    return () => controller.abort();
  }, [heroId]);

  const hero = detail?.hero as DetailHero | undefined;
  const live = heroes.find((h) => h.id === heroId) ?? null;
  const delta = deltas?.deltas.find((d) => d.id === heroId) ?? null;

  const history = useMemo(() => {
    if (!archive || !hero) return [];
    const key = (hero.name || heroId).toLowerCase();
    return archive.heroChangesByHero.get(key) ?? [];
  }, [archive, hero, heroId]);

  const record = useMemo(() => {
    if (!archive || !hero) return null;
    return archive.heroByName.get((hero.name || heroId).toLowerCase()) ?? null;
  }, [archive, hero, heroId]);

  const trendPoints = useMemo(
    () =>
      normalizeTrend(
        (trend?.points ?? []).map((point) => ({
          date: point.date,
          winRate: point.winRate,
          pickRate: point.pickRate,
          banRate: point.banRate,
        }))
      ),
    [trend]
  );

  const chartPatches = useMemo(() => normalizePatchHistory(history), [history]);

  if (status === 'loading') {
    return (
      <div className="page page--detail">
        <div className="skel skel--strip" aria-hidden="true" />
        <div className="skel skel--card" style={{ height: 98 }} aria-hidden="true" />
        <div className="kpirow" aria-hidden="true">
          {Array.from({ length: 4 }, (_, index) => (
            <div className="skel skel--stat" key={index} />
          ))}
        </div>
        <div className="skel skel--panel" aria-hidden="true" />
        <p className="sr-only" role="status">
          Memuat detail hero…
        </p>
      </div>
    );
  }

  if (status === 'error' || !hero) {
    return (
      <div className="page">
        <ErrorState detail={error} onRetry={() => navigate(`/heroes/${heroId}`)} />
        <Link to="/heroes" className="backlink">
          ← Kembali ke senarai hero
        </Link>
      </div>
    );
  }

  const name = hero.name;
  const heroSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const advChanges = advanceByHeroSlug.get(heroId) ?? advanceByHeroSlug.get(heroSlug) ?? [];
  const advTop = advChanges[0] ?? null;

  return (
    <div className="page page--detail">
      <Link to="/heroes" className="backlink">
        ← Kembali ke senarai hero
      </Link>

      <header className="detailhead">
        <Portrait
          name={name}
          iconUrl={hero.icon_url}
          portraitUrl={hero.portrait_url}
          roles={hero.roles}
          size={68}
        />
        <div className="detailhead__id">
          <h1 className="detailhead__name">{name}</h1>
          {hero.title ? <div className="detailhead__title">{hero.title}</div> : null}
          <div className="detailhead__meta">
            <TierBadge tier={hero.stats?.tier ?? live?.tier ?? null} />
            <span>{hero.roles.join(' · ') || '—'}</span>
            {hero.damage_type ? <span className="tag">{hero.damage_type}</span> : null}
            <Delta value={delta?.tier_score_delta ?? null} />
            {advTop ? (
              <Link
                to={`/advance-server?hero=${encodeURIComponent(advTop.slug)}`}
                className="adv-mini adv-mini--link"
              >
                ADV · {advTop.category}
              </Link>
            ) : null}
          </div>
        </div>
        <div className="detailhead__share">
          <ShareCard
            cardUrl={`/heroes/${encodeURIComponent(heroId)}/og`}
            title={`${name} — MLBB Almanac`}
            text={`${name}: win rate, tier dan sejarah patch`}
            shareUrl={`/heroes/${encodeURIComponent(heroId)}`}
          />
        </div>
      </header>

      {advTop ? (
        <Link
          to={`/advance-server?hero=${encodeURIComponent(advTop.slug)}`}
          className="adv-hero-notice"
        >
          <span className="adv-exp-badge adv-exp-badge--sm">EXPERIMENTAL</span>
          <span className="adv-hero-notice__text">
            <strong>{name}</strong> ada perubahan aktif di Advance Server
            {advanceServer?.patch_version ? ` (${advanceServer.patch_version})` : ''}:{' '}
            <span>{advTop.summary}</span>
          </span>
          <span className="adv-hero-notice__cta">Lihat →</span>
        </Link>
      ) : null}

      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'overview'}
          className={`tabs__btn${tab === 'overview' ? ' tabs__btn--on' : ''}`}
          onClick={() => setTab('overview')}
        >
          Overview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'balance'}
          className={`tabs__btn${tab === 'balance' ? ' tabs__btn--on' : ''}`}
          onClick={() => setTab('balance')}
        >
          Balance history
          {history.length > 0 ? <span className="tabs__count">{history.length}</span> : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'correlation'}
          className={`tabs__btn${tab === 'correlation' ? ' tabs__btn--on' : ''}`}
          onClick={() => setTab('correlation')}
        >
          Patch vs meta
        </button>
      </div>

      {tab === 'overview' ? (
        <div className="detailbody">
          <div className="kpirow">
            <div className="stat stat--rise">
              <div className="stat__label">Win rate</div>
              <div className="stat__value" data-accent="rise">
                {formatPercent(hero.stats?.win_rate)}
              </div>
              <div className="stat__note">rank {hero.stats?.rank_scope ?? 'all'}</div>
            </div>
            <div className="stat stat--live">
              <div className="stat__label">Pick rate</div>
              <div className="stat__value" data-accent="live">
                {formatPercent(hero.stats?.pick_rate)}
              </div>
            </div>
            <div className="stat stat--fall">
              <div className="stat__label">Ban rate</div>
              <div className="stat__value" data-accent="fall">
                {formatPercent(hero.stats?.ban_rate)}
              </div>
            </div>
            <div className="stat stat--archive">
              <div className="stat__label">Rilis</div>
              <div className="stat__value stat__value--sm" data-accent="archive">
                {record?.release_version && /\d/.test(record.release_version)
                  ? record.release_version
                  : hero.release_year ?? '—'}
              </div>
              {record?.release_date ? <div className="stat__note mono">{record.release_date}</div> : null}
            </div>
          </div>

          {hero.stats?.rates_by_rank ? (
            <section className="panel">
              <div className="panel__head">
                <h2 className="panel__title">Rate ikut rank</h2>
                <span className="panel__hint">pecahan tier semasa</span>
              </div>
              <div className="tablewrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th className="num">WR</th>
                      <th className="num">PR</th>
                      <th className="num">BR</th>
                      <th className="num">Tier</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(hero.stats.rates_by_rank).map(([rank, row]) => (
                      <tr key={rank}>
                        <td style={{ fontWeight: 600, color: 'var(--text)' }}>{rank}</td>
                        <td className="num">{formatPercent(row.win_rate)}</td>
                        <td className="num">{formatPercent(row.pick_rate)}</td>
                        <td className="num">{formatPercent(row.ban_rate)}</td>
                        <td className="num">
                          <TierBadge tier={row.tier} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          <section className="panel">
            <div className="panel__head">
              <h2 className="panel__title">Info</h2>
            </div>
            <div className="tablewrap">
              <table className="tbl">
                <tbody>
                  <tr>
                    <td className="muted" style={{ width: 160 }}>Role</td>
                    <td style={{ color: 'var(--text)' }}>{hero.roles.join(', ') || '—'}</td>
                  </tr>
                  <tr>
                    <td className="muted">Lane</td>
                    <td style={{ color: 'var(--text)' }}>{hero.lanes.join(', ') || '—'}</td>
                  </tr>
                  <tr>
                    <td className="muted">Tipe damage</td>
                    <td style={{ color: 'var(--text)' }}>{hero.damage_type ?? '—'}</td>
                  </tr>
                  <tr>
                    <td className="muted">Tipe serangan</td>
                    <td style={{ color: 'var(--text)' }}>{hero.attack_type ?? '—'}</td>
                  </tr>
                  <tr>
                    <td className="muted">Kesulitan</td>
                    <td className="mono">{hero.difficulty ?? '—'}</td>
                  </tr>
                  <tr>
                    <td className="muted">Harga</td>
                    <td className="mono tbl__gold">{hero.price ?? '—'}</td>
                  </tr>
                  <tr>
                    <td className="muted">Lane / release</td>
                    <td style={{ color: 'var(--text)' }}>
                      {(record?.lane ?? hero.lanes.join(', ')) || '—'}
                      {record?.release_date ? ` · ${record.release_date}` : ''}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {hero.skills?.length ? (
            <section className="panel">
              <div className="panel__head">
                <h2 className="panel__title">Skill</h2>
                <span className="panel__hint">{hero.skills.length} kebolehan</span>
              </div>
              <ul className="skills">
                {hero.skills.map((skill) => (
                  <li className="skills__row" key={skill.id}>
                    <SafeImg
                      src={skill.icon_url}
                      width={40}
                      height={40}
                      className="skills__icon"
                      fallbackText={(skill.label || skill.type || 'S').slice(0, 2).toUpperCase()}
                    />
                    <div className="skills__text">
                      <div className="skills__name">
                        <span>{skill.name}</span>
                        {skill.label ? <span className="tag">{skill.label}</span> : null}
                      </div>
                      {skill.description ? <div className="skills__desc">{skill.description}</div> : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : tab === 'balance' ? (
        <div className="detailbody">
          {archiveStatus === 'loading' ? (
            <section className="panel" aria-hidden="true">
              <div className="skel skel--panel" />
              <p className="sr-only" role="status">
                Memuat sejarah imbangan…
              </p>
            </section>
          ) : archiveStatus === 'error' ? (
            <ErrorState
              title="Data unavailable"
              detail={archiveError ?? 'Arkib tidak dapat dimuatkan.'}
              onRetry={reloadArchive}
            />
          ) : history.length === 0 ? (
            <EmptyState
              title="Tiada rekod perubahan"
              detail="Arkib tidak menyenaraikan perubahan patch untuk hero ini."
            />
          ) : (
            <section className="panel">
              <div className="panel__head">
                <h2 className="panel__title">Balance history</h2>
                <span className="panel__hint">{history.length} rekod</span>
              </div>
              <div className="tablewrap">
                <table className="tbl tbl--history">
                  <thead>
                    <tr>
                      <th>Tarikh</th>
                      <th>Patch</th>
                      <th>Jenis</th>
                      <th>Ringkasan</th>
                      <th>Lama → Baru</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...history].reverse().map((change, index) => (
                      <tr key={`${change.version}-${index}`} className={rowToneClass(change.change_type)}>
                        <td className="mono muted">
                          {change.date || '—'}
                          {isUnverified(change.date) || isUnverified(change.detail) ? (
                            <UnverifiedTag />
                          ) : null}
                        </td>
                        <td>
                          <Link to={`/patches/${encodeURIComponent(change.version)}`} className="tbl__version">
                            {change.version}
                          </Link>
                        </td>
                        <td>
                          <PatchTag type={change.change_type} />
                        </td>
                        <td className="tbl__summary">{change.detail || '—'}</td>
                        <td className="tbl__change">
                          <ChangeValue
                            type={change.change_type}
                            oldValue={change.old_value}
                            newValue={change.new_value}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="panel__foot">
                Sumber: arkib patch Mobile Legends · data{' '}
                {formatDateTime(archive?.core.manifest.generated_at ?? null)}
              </p>
            </section>
          )}
        </div>
      ) : (
        <div className="detailbody">
          <ErrorBoundary feature="Carta patch vs meta">
            {trendStatus === 'loading' ? (
              <div className="skel skel--chart" aria-hidden="true">
                <span className="sr-only" role="status">
                  Memuat siri live…
                </span>
              </div>
            ) : trendStatus === 'error' ? (
              <ErrorState
                title="Data unavailable"
                detail={trendError ?? 'Siri live tidak dapat dimuatkan.'}
                onRetry={() => navigate(`/heroes/${heroId}`)}
              />
            ) : (
              <Suspense
                fallback={
                  <div className="skel skel--chart" aria-hidden="true">
                    <span className="sr-only" role="status">
                      Memuat carta…
                    </span>
                  </div>
                }
              >
                <HeroMetaCorrelationChart
                  liveTrendData={trendPoints}
                  patchHistory={chartPatches}
                  heroName={name}
                  portraitUrl={hero.icon_url ?? hero.portrait_url}
                />
              </Suspense>
            )}
          </ErrorBoundary>

          <section className="panel">
            <div className="panel__head">
              <h2 className="panel__title">Apa yang dipaparkan</h2>
            </div>
            <p className="panel__foot" style={{ marginTop: 0 }}>
              Garis menegak warna = peristiwa patch (hijau buff, merah nerf, kuning
              adjustment/rework) yang tarikhnya berada dalam julat carta; patch
              lama di luar julat tidak dilukis. Satu titik = satu hari dari snapshot
              KV. Baris arkib tanpa tarikh tepat dilangkau — jumlahnya:{' '}
              {history.length - chartPatches.length} daripada {history.length}.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
