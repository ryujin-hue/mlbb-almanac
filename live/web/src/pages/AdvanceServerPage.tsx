/**
 * Advance Server - /advance-server
 *
 * Memaparkan nota patch eksperimental daripada suapan Reddit JSON atau
 * input manual pentadbir (kunci KV berasingan `advance_server_latest`).
 *
 * Reka bentuk mobile-first dengan lencana amaran jelas
 * "EXPERIMENTAL / BELUM RASMI" supaya tidak dikelirukan dengan Original Server.
 */
import { useEffect, useMemo, useState } from 'react';

import {
  EmptyState,
  ErrorState,
  Icon,
  Panel,
  PatchTag,
  Portrait,
  Stat,
} from '../components/ui';
import {
  useAlmanac,
  type AdvanceCategory,
  type AdvanceEntryKind,
} from '../data/AlmanacContext';
import { formatDateTime } from '../lib/format';
import { Link, useQueryParam } from '../router';

const CATEGORY_OPTIONS: readonly ('ALL' | AdvanceCategory)[] = [
  'ALL',
  'BUFF',
  'NERF',
  'ADJUST',
  'REVAMP',
  'NEW',
];

const KIND_LABELS: Record<AdvanceEntryKind, string> = {
  hero: 'Hero',
  item: 'Item',
  system: 'Sistem',
};

function dataStatusMeta(
  status: string | undefined,
  isManual: boolean | undefined,
  isStale: boolean | undefined
): { label: string; tone: 'fresh' | 'cached' | 'manual' | 'stale' | 'unavailable' } {
  if (status === 'manual' || isManual) return { label: 'MANUAL ADMIN', tone: 'manual' };
  if (status === 'stale' || isStale) return { label: 'DATA LAPUK', tone: 'stale' };
  if (status === 'fresh') return { label: 'DATA BAHARU', tone: 'fresh' };
  if (status === 'cached') return { label: 'CACHE', tone: 'cached' };
  return { label: 'BELUM TERSEDIA', tone: 'unavailable' };
}

function isBlockedText(text: string | undefined | null): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  return (
    lower.includes('blocked by network security') ||
    lower.includes('<!doctype html') ||
    lower.includes('<html')
  );
}

export function AdvanceServerPage() {
  const { advanceServer, advanceServerStatus, heroes, reload } = useAlmanac();
  const [heroParam, setHeroParam] = useQueryParam('hero', '');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'ALL' | AdvanceCategory>('ALL');
  const [kindFilter, setKindFilter] = useState<'all' | AdvanceEntryKind>('all');

  useEffect(() => {
    if (heroParam) {
      setQuery(heroParam.replace(/-/g, ' '));
    }
  }, [heroParam]);

  const heroBySlug = useMemo(() => {
    const map = new Map<string, (typeof heroes)[number]>();
    for (const hero of heroes) {
      map.set(hero.id, hero);
      map.set(hero.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''), hero);
    }
    return map;
  }, [heroes]);

  const changes = advanceServer?.changes ?? [];

  const counts = useMemo(() => {
    const stats = { buff: 0, nerf: 0, adjust: 0, revamp: 0, fresh: 0 };
    for (const item of changes) {
      if (item.category === 'BUFF') stats.buff += 1;
      else if (item.category === 'NERF') stats.nerf += 1;
      else if (item.category === 'REVAMP') stats.revamp += 1;
      else if (item.category === 'NEW') stats.fresh += 1;
      else stats.adjust += 1;
    }
    return stats;
  }, [changes]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return changes.filter((item) => {
      if (category !== 'ALL' && item.category !== category) return false;
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
      if (!needle) return true;
      return (
        item.name.toLowerCase().includes(needle) ||
        item.slug.includes(needle.replace(/\s+/g, '-')) ||
        item.summary.toLowerCase().includes(needle) ||
        item.details.some((line) => line.toLowerCase().includes(needle))
      );
    });
  }, [changes, query, category, kindFilter]);

  const resetFilters = () => {
    setQuery('');
    setCategory('ALL');
    setKindFilter('all');
    if (heroParam) setHeroParam(null);
  };

  const hasFilter = query.trim() !== '' || category !== 'ALL' || kindFilter !== 'all' || heroParam !== '';
  const safePostUrl =
    advanceServer?.post_url && /^https?:\/\//i.test(advanceServer.post_url)
      ? advanceServer.post_url
      : null;
  const statusBadge = dataStatusMeta(
    advanceServer?.data_status,
    advanceServer?.is_manual,
    advanceServer?.is_stale
  );
  const safeExcerpt =
    advanceServer?.raw_excerpt && !isBlockedText(advanceServer.raw_excerpt)
      ? advanceServer.raw_excerpt
      : null;
  const isFallback = advanceServer?.source_type === 'mlbb_official_fallback';
  const showStaleNotice = Boolean(
    advanceServer?.available && (advanceServer.data_status === 'stale' || advanceServer.is_stale)
  );
  const missingSecretsList = advanceServer?.missing_secrets ?? [];

  return (
    <div className="page page--advance">
      <header className="pagehead">
        <div className="pagehead__text">
          <div className="adv-badge-row">
            <span className="adv-exp-badge" role="note">
              <Icon name="warning" size={12} />
              EXPERIMENTAL / BELUM RASMI
            </span>
            {advanceServer ? (
              <span className={`adv-status adv-status--${statusBadge.tone}`}>
                {statusBadge.label}
              </span>
            ) : null}
            {advanceServer?.patch_version ? (
              <span className="adv-version mono">Patch {advanceServer.patch_version}</span>
            ) : null}
            {isFallback ? <span className="tag">Fallback Rasmi</span> : null}
          </div>
          <h1 className="pagehead__title">Advance Server</h1>
          <p className="pagehead__sub">
            Nota patch eksperimental diasingkan sepenuhnya daripada statistik Original Server.
            Perubahan ini tertakluk kepada pelarasan sebelum rilis rasmi.
          </p>
        </div>
      </header>

      <div className={`adv-banner${showStaleNotice ? ' adv-banner--stale' : ''}`} role="alert">
        <Icon name="warning" size={16} className="adv-banner__icon" />
        <div className="adv-banner__body">
          <strong>
            {showStaleNotice
              ? 'Memaparkan Data Simpanan Lapuk — '
              : 'Data Ujian Advance Server — Bukan Meta Rasmi. '}
          </strong>
          {advanceServer?.source ? `Sumber: ${advanceServer.source}. ` : ''}
          {advanceServer?.date ? `Tarikh nota: ${advanceServer.date}. ` : ''}
          {advanceServer?.fetched_at
            ? `Kemas kini terakhir: ${formatDateTime(advanceServer.fetched_at)} UTC. `
            : ''}
          {showStaleNotice && advanceServer?.message ? `${advanceServer.message} ` : ''}
          {safePostUrl ? (
            <a href={safePostUrl} target="_blank" rel="noreferrer noopener">
              Buka sumber →
            </a>
          ) : null}
        </div>
      </div>

      {advanceServerStatus === 'loading' ? (
        <>
          <div className="kpirow" aria-hidden="true">
            {Array.from({ length: 4 }, (_, index) => (
              <div className="skel skel--stat" key={index} />
            ))}
          </div>
          <div className="skel skel--strip" aria-hidden="true" />
          <div className="adv-grid" aria-hidden="true">
            {Array.from({ length: 6 }, (_, index) => (
              <div className="skel skel--card" key={index} />
            ))}
          </div>
          <p className="sr-only" role="status">
            Memuat nota patch Advance Server…
          </p>
        </>
      ) : advanceServerStatus === 'error' || !advanceServer?.available ? (
        <ErrorState
          title={
            advanceServer?.last_error_code === 'missing_credentials'
              ? 'Reddit OAuth belum dikonfigurasi'
              : 'Advance Server belum tersedia'
          }
          detail={
            advanceServer?.last_error_code === 'missing_credentials'
              ? `Tetapkan Cloudflare Worker Secrets (${missingSecretsList.join(', ') || 'REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET'}) untuk mengaktifkan suapan Reddit OAuth rasmi, atau hantar nota patch mentah melalui POST /api/advance-server/manual.`
              : (isBlockedText(advanceServer?.message)
                  ? 'Permintaan sumber disekat oleh keselamatan rangkaian. Gunakan sandaran manual pentadbir sementara isu diselesaikan.'
                  : (advanceServer?.message ??
                    'Suapan Reddit OAuth tidak dapat diakses buat masa ini. Pentadbir boleh menghantar nota patch mentah melalui POST /api/advance-server/manual.'))
          }
          source={advanceServer?.source ?? 'Reddit OAuth API (r/MobileLegendsGame)'}
          sourceUrl={advanceServer?.source_url}
          onRetry={reload}
        />
      ) : (
        <>
          <div className="kpirow">
            <Stat label="Buff" value={counts.buff} note="dinaikkan" accent="rise" bordered />
            <Stat label="Nerf" value={counts.nerf} note="diturunkan" accent="fall" bordered />
            <Stat
              label="Adjust / Revamp"
              value={counts.adjust + counts.revamp}
              note={`${counts.revamp} revamp`}
              accent="archive"
              bordered
            />
            <Stat label="Baru" value={counts.fresh} note="hero / item" accent="live" bordered />
          </div>

          <div className="toolbar toolbar--flat">
            <div className="toolbar__row">
              <div className="toolbar__search">
                <Icon name="search" size={14} />
                <input
                  type="search"
                  value={query}
                  placeholder="Cari hero, item, atau nota…"
                  aria-label="Cari perubahan Advance Server"
                  onChange={(event) => {
                    setQuery(event.target.value);
                    if (heroParam) setHeroParam(null);
                  }}
                />
              </div>

              <div className="toggle" role="group" aria-label="Tapis jenis entri">
                {(['all', 'hero', 'item'] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    className={`toggle__btn${kindFilter === kind ? ' toggle__btn--on' : ''}`}
                    aria-pressed={kindFilter === kind}
                    onClick={() => setKindFilter(kind)}
                  >
                    {kind === 'all' ? 'Semua' : KIND_LABELS[kind]}
                  </button>
                ))}
              </div>

              <span className="toolbar__count">{filtered.length} entri</span>
            </div>

            <div className="toolbar__row toolbar__scroll">
              <div className="pillrow" role="group" aria-label="Kategori perubahan">
                {CATEGORY_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    className={`pillchip${opt === 'BUFF' || opt === 'NERF' || opt === 'REVAMP' ? ' pillchip--gold' : ''}${
                      category === opt ? ' pillchip--on' : ''
                    }`}
                    aria-pressed={category === opt}
                    onClick={() => setCategory(opt)}
                  >
                    {opt === 'ALL' ? 'Semua' : opt}
                  </button>
                ))}
              </div>
              {hasFilter ? (
                <button type="button" className="btn btn--sm btn--ghost" onClick={resetFilters}>
                  Reset
                </button>
              ) : null}
            </div>
          </div>

          {filtered.length === 0 ? (
            changes.length === 0 && safeExcerpt ? (
              <Panel title={advanceServer.title ?? 'Ringkasan Advance Server'}>
                <p className="adv-raw">{safeExcerpt}</p>
              </Panel>
            ) : (
              <EmptyState
                title="Tiada perubahan sepadan"
                detail="Cuba ubah kategori, jenis entri, atau kosongkan carian."
                actionLabel="Reset filter"
                onAction={resetFilters}
              />
            )
          ) : (
            <div className="adv-grid">
              {filtered.map((item) => {
                const matchedHero = item.kind === 'hero' ? heroBySlug.get(item.slug) : undefined;
                const focused = heroParam !== '' && item.slug === heroParam.toLowerCase();
                return (
                  <article
                    className={`adv-card${focused ? ' adv-card--focused' : ''}`}
                    data-kind={item.category}
                    key={`${item.kind}-${item.slug}`}
                  >
                    <header className="adv-card__head">
                      {matchedHero ? (
                        <Portrait
                          name={matchedHero.name}
                          iconUrl={matchedHero.icon_url}
                          portraitUrl={matchedHero.portrait_url}
                          roles={matchedHero.roles}
                          size={36}
                        />
                      ) : null}
                      <div className="adv-card__id">
                        <div className="adv-card__title">
                          {matchedHero ? (
                            <Link to={`/heroes/${matchedHero.id}`} className="adv-card__link">
                              {item.name}
                            </Link>
                          ) : (
                            <span>{item.name}</span>
                          )}
                        </div>
                        <span className="adv-card__kind">{KIND_LABELS[item.kind]}</span>
                      </div>
                      <PatchTag type={item.category} />
                    </header>

                    {item.details.length > 0 ? (
                      <ul className="adv-card__list">
                        {item.details.map((line, index) => (
                          <li key={index}>{line}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="adv-card__summary">{item.summary}</p>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {advanceServer.recent_posts.length > 0 ? (
            <Panel title="Arkib pos Reddit terkini" hint="r/MobileLegendsGame">
              <ul className="adv-posts">
                {advanceServer.recent_posts.map((post) => {
                  const safeUrl = /^https?:\/\//i.test(post.url) ? post.url : null;
                  return (
                    <li className="adv-posts__row" key={post.url}>
                      {post.version ? (
                        <span className="adv-version mono">{post.version}</span>
                      ) : (
                        <span className="adv-version mono muted">ADV</span>
                      )}
                      <span className="adv-posts__title">
                        {safeUrl ? (
                          <a href={safeUrl} target="_blank" rel="noreferrer noopener">
                            {post.title}
                          </a>
                        ) : (
                          post.title
                        )}
                      </span>
                      {post.date ? <span className="mono muted">{post.date}</span> : null}
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ) : null}
        </>
      )}
    </div>
  );
}
