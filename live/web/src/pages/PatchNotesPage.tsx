/**
 * Patch Notes - artikel patch notes daripada MLBB Hub.
 *
 * Halaman shell dipaparkan serta-merta. Data luar dinormalisasi sebelum
 * digunakan supaya satu artikel rosak tidak menyebabkan React gagal render.
 */
import { useMemo, useState } from 'react';

import { useAlmanac, type PatchNoteArticle } from '../data/AlmanacContext';
import { formatDateTime } from '../lib/format';
import { Link } from '../router';
import { EmptyState, ErrorState, Panel, StateBlock } from '../components/ui';

const SOURCE_URL = 'https://mlbbhub.com/news/';

function normalizeArticles(value: unknown): PatchNoteArticle[] {
  if (!Array.isArray(value)) return [];

  return value
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      version: typeof item.version === 'string' ? item.version : null,
      title: typeof item.title === 'string' && item.title.trim() ? item.title : 'Untitled patch note',
      url: typeof item.url === 'string' && /^https?:\/\//i.test(item.url) ? item.url : SOURCE_URL,
      published_at: typeof item.published_at === 'string' ? item.published_at : null,
      summary: typeof item.summary === 'string' ? item.summary : '',
      image: typeof item.image === 'string' && /^https?:\/\//i.test(item.image) ? item.image : null,
      blocks: Array.isArray(item.blocks)
        ? item.blocks
            .filter(
              (block): block is { kind: 'h' | 'p'; text: string } =>
                Boolean(
                  block &&
                    typeof block === 'object' &&
                    ((block as Record<string, unknown>).kind === 'h' ||
                      (block as Record<string, unknown>).kind === 'p') &&
                    typeof (block as Record<string, unknown>).text === 'string'
                )
            )
        : [],
    }));
}

export function PatchNotesPage() {
  const { patchNotes, patchNotesStatus, archive } = useAlmanac();
  const [query, setQuery] = useState('');
  const [openUrl, setOpenUrl] = useState<string | null>(null);

  const archiveVersions = useMemo(() => {
    const set = new Set<string>();
    for (const patch of archive?.core.patches ?? []) set.add(patch.version);
    return set;
  }, [archive]);

  const articles = useMemo(() => {
    const list = normalizeArticles(patchNotes?.articles);
    const needle = query.trim().toLowerCase();
    if (!needle) return list;
    return list.filter(
      (article) =>
        article.title.toLowerCase().includes(needle) ||
        (article.version ?? '').toLowerCase().includes(needle) ||
        article.summary.toLowerCase().includes(needle)
    );
  }, [patchNotes, query]);

  const sourceUrl =
    typeof patchNotes?.source_url === 'string' && /^https?:\/\//i.test(patchNotes.source_url)
      ? patchNotes.source_url
      : SOURCE_URL;
  const source = typeof patchNotes?.source === 'string' ? patchNotes.source : 'MLBB Hub';
  const fetchedAt =
    typeof patchNotes?.fetched_at === 'string' && patchNotes.fetched_at
      ? formatDateTime(patchNotes.fetched_at)
      : 'masa tidak diketahui';

  return (
    <div className="page page--patchnotes">
      <div className="pagehead">
        <h1 className="pagehead__title">Patch Notes</h1>
        <p className="pagehead__sub">
          {patchNotes
            ? `${typeof patchNotes.count === 'number' ? patchNotes.count : articles.length} artikel daripada ${source}. Ditarik ${fetchedAt} UTC. Teks adalah kandungan MLBB Hub - `
            : 'Artikel dan konteks kemas kini permainan daripada MLBB Hub. '}
          <a href={sourceUrl} target="_blank" rel="noreferrer noopener">
            {patchNotes ? 'buka sumber' : 'MLBB Hub'}
          </a>
          .
        </p>
      </div>

      {patchNotesStatus === 'loading' ? (
        <StateBlock label="Memuat patch notes…" />
      ) : patchNotesStatus === 'error' || !patchNotes?.available ? (
        <ErrorState
          title="Patch Notes tidak tersedia"
          detail={
            patchNotes?.message ??
            'Sumber MLBB Hub tidak dapat dimuatkan sekarang. Halaman lain masih boleh digunakan.'
          }
          source={source}
          sourceUrl={sourceUrl}
        />
      ) : (
        <>
          <div className="toolbar toolbar--flat">
            <div className="toolbar__row">
              <div className="toolbar__search">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" strokeLinecap="round" />
                </svg>
                <input
                  type="search"
                  value={query}
                  placeholder="Cari patch notes…"
                  aria-label="Cari patch notes"
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <span className="toolbar__count">{articles.length} artikel</span>
            </div>
          </div>

          {articles.length === 0 ? (
            <EmptyState
              title="Tiada artikel sepadan"
              detail="Cuba versi patch lain, atau kosongkan carian."
            />
          ) : (
            <ul className="notelist">
              {articles.map((article) => {
                const inArchive = article.version ? archiveVersions.has(article.version) : false;
                const open = openUrl === article.url;
                return (
                  <li className="notecard" key={article.url}>
                    <div className="notecard__grid">
                      {article.image ? (
                        <img
                          className="notecard__img"
                          src={article.image}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          width={320}
                          height={180}
                          referrerPolicy="no-referrer"
                        />
                      ) : null}
                      <div className="notecard__body">
                        <div className="notecard__meta">
                          {article.version ? (
                            <Link to={`/patches/${encodeURIComponent(article.version)}`} className="notecard__version">
                              {article.version}
                            </Link>
                          ) : null}
                          {article.published_at ? (
                            <span className="muted">{formatDateTime(article.published_at)}</span>
                          ) : null}
                          {inArchive ? <span className="chip chip--tiny">Ada dalam arkib</span> : null}
                        </div>
                        <h2 className="notecard__title">
                          <a href={article.url} target="_blank" rel="noreferrer noopener">
                            {article.title}
                          </a>
                        </h2>
                        {article.summary ? <p className="notecard__summary">{article.summary}</p> : null}
                        <div className="notecard__actions">
                          <button
                            type="button"
                            className="btn btn--sm"
                            onClick={() => setOpenUrl(open ? null : article.url)}
                            aria-expanded={open}
                          >
                            {open ? 'Tutup' : 'Baca penuh'}
                          </button>
                          <a className="btn btn--sm" href={article.url} target="_blank" rel="noreferrer noopener">
                            Sumber
                          </a>
                        </div>
                        {open ? (
                          <div className="notecard__body-text">
                            {article.blocks.map((block, index) =>
                              block.kind === 'h' ? <h3 key={index}>{block.text}</h3> : <p key={index}>{block.text}</p>
                            )}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <Panel title="Mengapa sumber luar?" className="panel--spaced">
        <p className="muted">
          Almanac menyimpan perubahan hero dan item yang diekstrak daripada nota patch rasmi. Artikel
          ini ialah Companion penulisan daripada MLBB Hub - berguna untuk konteks dan sebab di sebalik
          perubahan, tetapi bukan sumber rasmi Moonton.
        </p>
      </Panel>
    </div>
  );
}
