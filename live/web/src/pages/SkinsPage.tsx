/**
 * Skins & Skin Survey - /skins
 *
 * Dua tab utama:
 *   1. Kalendar Skin & Acara — data automatik daripada MLBBDex Public API v1
 *      (Mobile Legends Wiki, CC BY-SA).
 *   2. Survey Skin — penjejak undian/konsep skin dalam game (tiada API rasmi
 *      Moonton) yang diurus pentadbir melalui POST / DELETE /api/skin-surveys/manual.
 *
 * Token admin disimpan dalam memori React sahaja — TIDAK pernah ditulis ke
 * localStorage, sessionStorage, atau console log.
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';

import { EmptyState, ErrorState, Icon, Panel, Portrait, Stat } from '../components/ui';
import { useAlmanac } from '../data/AlmanacContext';
import { API, fetchJson } from '../data/client';
import { formatDateTime } from '../lib/format';
import { Link, useQueryParam } from '../router';

interface SkinRelease {
  id: string;
  hero: string;
  name: string;
  release: string | null;
  rarity: string | null;
  series: string | null;
  image: string | null;
}

interface SkinEvent {
  name: string;
  kind: string;
  hero: string | null;
  skin: string | null;
  start: string | null;
  end: string | null;
  image: string | null;
  link: string | null;
}

interface SkinsPayload {
  available: boolean;
  source: string;
  source_url: string;
  license: string;
  data_status: 'fresh' | 'cached' | 'stale' | 'unavailable';
  is_stale?: boolean;
  fetched_at: string;
  skin_count: number;
  event_count: number;
  skins: SkinRelease[];
  events: SkinEvent[];
  message?: string;
}

type SurveyStatus = 'active' | 'planned' | 'ended';

interface SkinSurveyEntry {
  id: string;
  hero: string;
  hero_slug: string;
  title: string;
  tier: string;
  themes: string[];
  status: SurveyStatus;
  survey_date: string;
  source_label: string;
  source_url: string | null;
  image_url: string | null;
  notes: string;
  submitted_at: string;
}

interface SkinSurveysPayload {
  available: boolean;
  count: number;
  updated_at: string | null;
  surveys: SkinSurveyEntry[];
}

const SURVEY_STATUS_LABEL: Record<SurveyStatus, string> = {
  active: 'AKTIF',
  planned: 'DIRANCANG',
  ended: 'TAMAT',
};

function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return /^https?:\/\//i.test(raw) ? raw : null;
}

function formatEventWindow(start: string | null, end: string | null): string {
  const s = start ? start.slice(0, 10) : '';
  const e = end ? end.slice(0, 10) : '';
  if (s && e) return `${s} → ${e}`;
  return s || e || 'Tarikh akan diumumkan';
}

function SkinArtwork({
  src,
  alt,
  fallbackText,
}: {
  src: string | null;
  alt: string;
  fallbackText: string;
}) {
  const [broken, setBroken] = useState(false);
  const safeSrc = safeExternalUrl(src);

  if (!safeSrc || broken) {
    return (
      <div className="skin-art skin-art--empty" aria-hidden="true">
        <span>{fallbackText.slice(0, 2).toUpperCase()}</span>
      </div>
    );
  }
  return (
    <div className="skin-art">
      <img
        src={safeSrc}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setBroken(true)}
      />
    </div>
  );
}

export function SkinsPage() {
  const { heroes } = useAlmanac();
  const [tabParam, setTabParam] = useQueryParam('tab', 'calendar');
  const activeTab = tabParam === 'surveys' ? 'surveys' : 'calendar';

  const [skinsData, setSkinsData] = useState<SkinsPayload | null>(null);
  const [skinsState, setSkinsState] = useState<'loading' | 'ready' | 'error'>('loading');

  const [surveysData, setSurveysData] = useState<SkinSurveysPayload | null>(null);
  const [surveysState, setSurveysState] = useState<'loading' | 'ready' | 'error'>('loading');

  const [query, setQuery] = useState('');
  const [seriesFilter, setSeriesFilter] = useState('ALL');
  const [surveyFilter, setSurveyFilter] = useState<'ALL' | SurveyStatus>('ALL');

  // Panel Admin Survey (token dalam memori sahaja, tidak pernah disimpan ke storan)
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminToken, setAdminToken] = useState('');
  const [formHero, setFormHero] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formTier, setFormTier] = useState('Epic');
  const [formThemes, setFormThemes] = useState('');
  const [formStatus, setFormStatus] = useState<SurveyStatus>('active');
  const [formDate, setFormDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [formSourceUrl, setFormSourceUrl] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formBusy, setFormBusy] = useState(false);
  const [formMsg, setFormMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const heroBySlug = useMemo(() => {
    const map = new Map<string, (typeof heroes)[number]>();
    for (const hero of heroes) {
      map.set(hero.id, hero);
      map.set(hero.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''), hero);
    }
    return map;
  }, [heroes]);

  const loadSkins = useCallback(async (force = false) => {
    setSkinsState('loading');
    try {
      const data = await fetchJson<SkinsPayload>(API.skins(), { force });
      setSkinsData(data);
      setSkinsState('ready');
    } catch {
      setSkinsState('error');
    }
  }, []);

  const loadSurveys = useCallback(async () => {
    setSurveysState('loading');
    try {
      const res = await fetch(API.skinSurveys(), { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as SkinSurveysPayload;
      setSurveysData(data);
      setSurveysState('ready');
    } catch {
      setSurveysState('error');
    }
  }, []);

  useEffect(() => {
    void loadSkins();
    void loadSurveys();
  }, [loadSkins, loadSurveys]);

  const seriesOptions = useMemo(() => {
    const set = new Set<string>();
    for (const skin of skinsData?.skins ?? []) {
      if (skin.series) set.add(skin.series);
    }
    return ['ALL', ...[...set].sort((a, b) => a.localeCompare(b))];
  }, [skinsData]);

  const filteredSkins = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (skinsData?.skins ?? []).filter((skin) => {
      if (seriesFilter !== 'ALL' && skin.series !== seriesFilter) return false;
      if (!needle) return true;
      return (
        skin.name.toLowerCase().includes(needle) ||
        skin.hero.toLowerCase().includes(needle) ||
        (skin.series ?? '').toLowerCase().includes(needle) ||
        (skin.rarity ?? '').toLowerCase().includes(needle)
      );
    });
  }, [skinsData, query, seriesFilter]);

  const filteredSurveys = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (surveysData?.surveys ?? []).filter((entry) => {
      if (surveyFilter !== 'ALL' && entry.status !== surveyFilter) return false;
      if (!needle) return true;
      return (
        entry.hero.toLowerCase().includes(needle) ||
        entry.title.toLowerCase().includes(needle) ||
        entry.tier.toLowerCase().includes(needle) ||
        entry.themes.some((t) => t.toLowerCase().includes(needle))
      );
    });
  }, [surveysData, query, surveyFilter]);

  const activeSurveyCount = (surveysData?.surveys ?? []).filter((s) => s.status === 'active').length;

  async function handleSubmitSurvey(event: FormEvent) {
    event.preventDefault();
    setFormMsg(null);
    if (!adminToken.trim()) {
      setFormMsg({ kind: 'err', text: 'Masukkan Bearer token admin (REFRESH_API_TOKEN).' });
      return;
    }
    setFormBusy(true);
    try {
      const res = await fetch('/api/skin-surveys/manual', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken.trim()}`,
        },
        body: JSON.stringify({
          hero: formHero.trim(),
          title: formTitle.trim(),
          tier: formTier.trim(),
          themes: formThemes,
          status: formStatus,
          survey_date: formDate,
          source_url: formSourceUrl.trim(),
          notes: formNotes.trim(),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; data?: SkinSurveysPayload };
      if (!res.ok || !json.ok) {
        setFormMsg({ kind: 'err', text: json.message ?? `Ralat HTTP ${res.status}` });
        return;
      }
      if (json.data) setSurveysData(json.data);
      setFormHero('');
      setFormTitle('');
      setFormThemes('');
      setFormSourceUrl('');
      setFormNotes('');
      setFormMsg({ kind: 'ok', text: 'Survey skin berjaya disimpan ke Cloudflare KV.' });
    } catch {
      setFormMsg({ kind: 'err', text: 'Gagal menghubungi endpoint admin.' });
    } finally {
      setFormBusy(false);
    }
  }

  async function handleDeleteSurvey(id: string) {
    if (!adminToken.trim()) {
      setAdminOpen(true);
      setFormMsg({ kind: 'err', text: 'Masukkan Bearer token admin untuk memadam entri.' });
      return;
    }
    setFormBusy(true);
    setFormMsg(null);
    try {
      const res = await fetch(`/api/skin-surveys/manual?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken.trim()}` },
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; data?: SkinSurveysPayload };
      if (!res.ok || !json.ok) {
        setFormMsg({ kind: 'err', text: json.message ?? `Gagal memadam (HTTP ${res.status})` });
        return;
      }
      if (json.data) setSurveysData(json.data);
      setFormMsg({ kind: 'ok', text: 'Entri survey berjaya dipadam.' });
    } catch {
      setFormMsg({ kind: 'err', text: 'Ralat rangkaian semasa memadam entri.' });
    } finally {
      setFormBusy(false);
    }
  }

  return (
    <div className="page page--skins">
      <header className="pagehead">
        <div className="pagehead__text">
          <div className="adv-badge-row">
            <span className="adv-version mono">CC BY-SA · MLBBDex</span>
            <span className="tag">Skin & Acara</span>
          </div>
          <h1 className="pagehead__title">Skins & Survey</h1>
          <p className="pagehead__sub">
            Kalendar rilis skin terkini serta acara bulanan daripada Mobile Legends Wiki
            (MLBBDex API v1), digandingkan dengan penjejak manual untuk survey konsep skin
            dalam game.
          </p>
        </div>
      </header>

      <div className="kpirow">
        <Stat label="Skin Terkini" value={skinsData?.skin_count ?? '—'} note="rilis / diumum" bordered />
        <Stat label="Acara Aktif" value={skinsData?.event_count ?? '—'} note="StarLight / dll." accent="live" bordered />
        <Stat label="Survey Direkod" value={surveysData?.count ?? '—'} note={`${activeSurveyCount} aktif`} accent="archive" bordered />
      </div>

      <div className="toolbar toolbar--flat">
        <div className="toolbar__row">
          <div className="toggle" role="tablist" aria-label="Pilih paparan skin">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'calendar'}
              className={`toggle__btn${activeTab === 'calendar' ? ' toggle__btn--on' : ''}`}
              onClick={() => setTabParam('calendar')}
            >
              Kalendar Skin
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'surveys'}
              className={`toggle__btn${activeTab === 'surveys' ? ' toggle__btn--on' : ''}`}
              onClick={() => setTabParam('surveys')}
            >
              Survey Skin
            </button>
          </div>

          <div className="toolbar__search">
            <Icon name="search" size={14} />
            <input
              type="search"
              value={query}
              placeholder={activeTab === 'calendar' ? 'Cari skin, hero, atau siri…' : 'Cari survey atau tema…'}
              aria-label="Cari skin atau survey"
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        {activeTab === 'calendar' ? (
          <div className="toolbar__row toolbar__scroll">
            <div className="pillrow" role="group" aria-label="Tapis siri skin">
              {seriesOptions.slice(0, 12).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={`pillchip${seriesFilter === opt ? ' pillchip--on' : ''}`}
                  aria-pressed={seriesFilter === opt}
                  onClick={() => setSeriesFilter(opt)}
                >
                  {opt === 'ALL' ? 'Semua siri' : opt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="toolbar__row toolbar__scroll">
            <div className="pillrow" role="group" aria-label="Tapis status survey">
              {(['ALL', 'active', 'planned', 'ended'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={`pillchip${surveyFilter === opt ? ' pillchip--on' : ''}`}
                  aria-pressed={surveyFilter === opt}
                  onClick={() => setSurveyFilter(opt)}
                >
                  {opt === 'ALL' ? 'Semua status' : SURVEY_STATUS_LABEL[opt]}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              aria-expanded={adminOpen}
              onClick={() => setAdminOpen((v) => !v)}
            >
              {adminOpen ? 'Tutup Admin' : 'Admin: Tambah Survey'}
            </button>
          </div>
        )}
      </div>

      {activeTab === 'calendar' ? (
        <>
          {skinsState === 'loading' ? (
            <div className="skin-grid" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => (
                <div className="skel skel--card" key={i} />
              ))}
            </div>
          ) : skinsState === 'error' || !skinsData?.available ? (
            <ErrorState
              title="Kalendar skin belum tersedia"
              detail={skinsData?.message ?? 'Sumber MLBBDex API v1 tidak dapat dicapai buat masa ini.'}
              source="MLBBDex API v1 (Mobile Legends Wiki)"
              sourceUrl="https://mlbbdex.com/api/v1/skins"
              onRetry={() => void loadSkins(true)}
            />
          ) : (
            <>
              {skinsData.events.length > 0 ? (
                <Panel title="Acara Skin Semasa" hint={skinsData.fetched_at ? `Dikemas kini ${formatDateTime(skinsData.fetched_at)} UTC` : ''}>
                  <div className="skin-events">
                    {skinsData.events.map((ev) => {
                      const href = safeExternalUrl(ev.link);
                      return (
                        <article className="skin-event" key={`${ev.kind}-${ev.name}`}>
                          <SkinArtwork src={ev.image} alt={ev.name} fallbackText={ev.hero ?? ev.name} />
                          <div className="skin-event__body">
                            <span className="adv-version mono">{ev.kind.toUpperCase()}</span>
                            <h3 className="skin-event__title">{ev.name}</h3>
                            <p className="skin-event__meta mono">{formatEventWindow(ev.start, ev.end)}</p>
                            {href ? (
                              <a className="skin-event__link" href={href} target="_blank" rel="noreferrer noopener">
                                Lihat butiran acara →
                              </a>
                            ) : null}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </Panel>
              ) : null}

              {filteredSkins.length === 0 ? (
                <EmptyState
                  title="Tiada skin sepadan"
                  detail="Cuba kosongkan carian atau tukar penapis siri."
                  actionLabel="Reset filter"
                  onAction={() => {
                    setQuery('');
                    setSeriesFilter('ALL');
                  }}
                />
              ) : (
                <div className="skin-grid">
                  {filteredSkins.map((skin) => {
                    const matchedHero = heroBySlug.get(skin.hero.toLowerCase());
                    return (
                      <article className="skin-card" key={skin.id}>
                        <SkinArtwork src={skin.image} alt={`${skin.name} (${skin.hero})`} fallbackText={skin.hero} />
                        <div className="skin-card__body">
                          <div className="skin-card__head">
                            {matchedHero ? (
                              <Portrait
                                name={matchedHero.name}
                                iconUrl={matchedHero.icon_url}
                                portraitUrl={matchedHero.portrait_url}
                                roles={matchedHero.roles}
                                size={28}
                              />
                            ) : null}
                            <div className="skin-card__id">
                              <h3 className="skin-card__name">{skin.name}</h3>
                              <span className="skin-card__hero">
                                {matchedHero ? (
                                  <Link to={`/heroes/${matchedHero.id}`}>{matchedHero.name}</Link>
                                ) : (
                                  skin.hero
                                )}
                              </span>
                            </div>
                          </div>
                          <div className="skin-card__tags">
                            {skin.rarity ? <span className="tag">{skin.rarity}</span> : null}
                            {skin.series ? <span className="adv-version mono">{skin.series}</span> : null}
                            {skin.release ? <span className="mono muted">{skin.release}</span> : null}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
              <p className="skin-credit">
                Sumber:{' '}
                <a href="https://mlbbdex.com/api/v1/skins" target="_blank" rel="noreferrer noopener">
                  MLBBDex API v1
                </a>{' '}
                (Mobile Legends Wiki, {skinsData.license}). Ini ialah senarai skin yang diumumkan/dirilis,
                bukan draf undian dalam game.
              </p>
            </>
          )}
        </>
      ) : (
        <>
          <div className="adv-banner" role="note">
            <Icon name="warning" size={16} className="adv-banner__icon" />
            <div className="adv-banner__body">
              <strong>Tiada API Rasmi Survey Skin. </strong>
              Moonton menghantar undian konsep skin secara langsung dalam mel/tab acara game.
              Senarai di bawah direkod secara manual oleh pentadbir melalui{' '}
              <code>POST /api/skin-surveys/manual</code>.
            </div>
          </div>

          {adminOpen ? (
            <Panel title="Admin: Tambah Survey Skin" hint="Dilindungi REFRESH_API_TOKEN (memori sahaja)">
              <form className="survey-form" onSubmit={(e) => void handleSubmitSurvey(e)}>
                <div className="survey-form__grid">
                  <label className="survey-field">
                    <span>Bearer Token Admin</span>
                    <input
                      type="password"
                      autoComplete="off"
                      placeholder="Masukkan REFRESH_API_TOKEN"
                      value={adminToken}
                      onChange={(e) => setAdminToken(e.target.value)}
                    />
                  </label>
                  <label className="survey-field">
                    <span>Nama Hero *</span>
                    <input
                      type="text"
                      required
                      placeholder="cth. Hilda"
                      value={formHero}
                      onChange={(e) => setFormHero(e.target.value)}
                    />
                  </label>
                  <label className="survey-field">
                    <span>Tajuk Survey *</span>
                    <input
                      type="text"
                      required
                      placeholder="cth. Hilda Zenith Concept Poll"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                    />
                  </label>
                  <label className="survey-field">
                    <span>Tier / Siri</span>
                    <input
                      type="text"
                      placeholder="Epic / Collector / Zenith"
                      value={formTier}
                      onChange={(e) => setFormTier(e.target.value)}
                    />
                  </label>
                  <label className="survey-field">
                    <span>Status</span>
                    <select value={formStatus} onChange={(e) => setFormStatus(e.target.value as SurveyStatus)}>
                      <option value="active">Aktif</option>
                      <option value="planned">Dirancang</option>
                      <option value="ended">Tamat</option>
                    </select>
                  </label>
                  <label className="survey-field">
                    <span>Tarikh Survey</span>
                    <input
                      type="date"
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                    />
                  </label>
                </div>
                <label className="survey-field">
                  <span>Pilihan Tema (pisahkan dengan koma)</span>
                  <input
                    type="text"
                    placeholder="Solar Valkyrie, Cyber Guardian, Astral Warden"
                    value={formThemes}
                    onChange={(e) => setFormThemes(e.target.value)}
                  />
                </label>
                <label className="survey-field">
                  <span>Pautan Sumber Rasmi / Komuniti (https://)</span>
                  <input
                    type="url"
                    placeholder="https://..."
                    value={formSourceUrl}
                    onChange={(e) => setFormSourceUrl(e.target.value)}
                  />
                </label>
                <label className="survey-field">
                  <span>Nota Ringkas</span>
                  <textarea
                    rows={2}
                    placeholder="Ringkasan konsep skin atau catatan tarikh undian…"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                  />
                </label>
                <div className="survey-form__actions">
                  <button type="submit" className="btn btn--primary" disabled={formBusy}>
                    {formBusy ? 'Menyimpan…' : 'Simpan Survey'}
                  </button>
                  {formMsg ? (
                    <span className={`survey-msg survey-msg--${formMsg.kind}`} role="status">
                      {formMsg.text}
                    </span>
                  ) : null}
                </div>
              </form>
            </Panel>
          ) : null}

          {surveysState === 'loading' ? (
            <div className="adv-grid" aria-hidden="true">
              {Array.from({ length: 3 }, (_, i) => (
                <div className="skel skel--card" key={i} />
              ))}
            </div>
          ) : surveysState === 'error' ? (
            <ErrorState
              title="Gagal memuat senarai survey"
              detail="Endpoint /api/skin-surveys tidak dapat dihubungi buat masa ini."
              onRetry={() => void loadSurveys()}
            />
          ) : filteredSurveys.length === 0 ? (
            adminOpen ? (
              <EmptyState
                title="Belum ada survey skin direkodkan"
                detail="Lengkapkan borang Admin di atas untuk merekod undian konsep skin dalam game atau komuniti."
              />
            ) : (
              <EmptyState
                title="Belum ada survey skin direkodkan"
                detail="Gunakan butang Admin: Tambah Survey di atas untuk merekod undian konsep skin dalam game atau komuniti."
                actionLabel="Buka Panel Admin"
                onAction={() => setAdminOpen(true)}
              />
            )
          ) : (
            <div className="adv-grid">
              {filteredSurveys.map((entry) => {
                const matchedHero = heroBySlug.get(entry.hero_slug);
                const safeLink = safeExternalUrl(entry.source_url);
                return (
                  <article className="adv-card survey-card" data-status={entry.status} key={entry.id}>
                    <header className="adv-card__head">
                      {matchedHero ? (
                        <Portrait
                          name={matchedHero.name}
                          iconUrl={matchedHero.icon_url}
                          portraitUrl={matchedHero.portrait_url}
                          roles={matchedHero.roles}
                          size={34}
                        />
                      ) : null}
                      <div className="adv-card__id">
                        <div className="adv-card__title">{entry.title}</div>
                        <span className="adv-card__kind">
                          {entry.hero} · {entry.tier} · {entry.survey_date}
                        </span>
                      </div>
                      <span className={`survey-status survey-status--${entry.status}`}>
                        {SURVEY_STATUS_LABEL[entry.status]}
                      </span>
                    </header>

                    {entry.themes.length > 0 ? (
                      <div className="survey-themes">
                        {entry.themes.map((theme) => (
                          <span className="tag" key={theme}>
                            {theme}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    {entry.notes ? <p className="adv-card__summary">{entry.notes}</p> : null}

                    <footer className="survey-card__foot">
                      {safeLink ? (
                        <a href={safeLink} target="_blank" rel="noreferrer noopener">
                          {entry.source_label} →
                        </a>
                      ) : (
                        <span className="muted">{entry.source_label}</span>
                      )}
                      {adminOpen ? (
                        <button
                          type="button"
                          className="btn btn--sm btn--ghost"
                          disabled={formBusy}
                          onClick={() => void handleDeleteSurvey(entry.id)}
                        >
                          Padam
                        </button>
                      ) : null}
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
