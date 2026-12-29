/**
 * Indeks patch - /patches
 *
 * Patch terkini dipin di atas dengan aksen emas; senarai penuh di bawah.
 */
import { useMemo, useState } from 'react';

import { EmptyState, ErrorState, Icon, PatchTag } from '../components/ui';
import type { ArchiveIndex } from '../data/archive';
import { Link } from '../router';

interface Props {
  archive: ArchiveIndex | null;
  archiveStatus: 'loading' | 'ready' | 'error';
  archiveError?: string | null;
  reloadArchive?: () => void;
}

export function PatchesPage({ archive, archiveStatus, archiveError, reloadArchive }: Props) {
  const [query, setQuery] = useState('');

  const patches = archive?.core.patches ?? [];

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return patches;
    return patches.filter(
      (patch) =>
        patch.version.toLowerCase().includes(needle) ||
        patch.date.toLowerCase().includes(needle)
    );
  }, [patches, query]);

  const current = patches[patches.length - 1] ?? null;

  if (archiveStatus === 'loading') {
    return (
      <div className="page page--patches">
        <div className="skel skel--strip" aria-hidden="true" />
        <div className="skel skel--card" aria-hidden="true" />
        <div className="skel skel--panel" aria-hidden="true" />
        <p className="sr-only" role="status">
          Memuat arkib patch…
        </p>
      </div>
    );
  }

  if (archiveStatus === 'error' || !archive) {
    return (
      <div className="page">
        <ErrorState
          title="Data unavailable"
          detail={archiveError ?? 'Arkib patch tidak dapat dimuatkan.'}
          onRetry={reloadArchive}
        />
      </div>
    );
  }

  return (
    <div className="page page--patches">
      <header className="pagehead">
        <div className="pagehead__text">
          <h1 className="pagehead__title">Arkib Patch</h1>
          <p className="pagehead__sub">
            {patches.length} versi patch sejak 2016 berserta ringkasan perubahan hero, item, dan sistem.
          </p>
        </div>
      </header>

      {current ? (
        <Link to={`/patches/${encodeURIComponent(current.version)}`} className="pin">
          <div>
            <div className="pin__label">Patch terkini</div>
            <div className="pin__version">{current.version}</div>
          </div>
          <div className="pin__meta">
            <span>{current.date || '—'}</span>
            <span>{current.hero_change_count} perubahan hero</span>
            <span>{current.item_change_count} perubahan item</span>
          </div>
        </Link>
      ) : null}

      <div className="toolbar toolbar--flat">
        <div className="toolbar__row">
          <div className="toolbar__search">
            <Icon name="search" size={14} />
            <input
              type="search"
              value={query}
              placeholder="Cari versi patch atau tarikh…"
              aria-label="Cari versi patch"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <span className="toolbar__count">{filtered.length} versi</span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Tiada versi patch sepadan"
          detail="Cuba nombor versi atau tahun lain."
          actionLabel="Reset carian"
          onAction={() => setQuery('')}
        />
      ) : (
      <div className="tablewrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Versi</th>
              <th>Tarikh</th>
              <th className="num">Hero</th>
              <th className="num">Item</th>
              <th>Nota</th>
            </tr>
          </thead>
          <tbody>
            {filtered
              .slice()
              .reverse()
              .map((patch) => (
                <tr key={patch.version}>
                  <td>
                    <Link to={`/patches/${encodeURIComponent(patch.version)}`} className="tbl__patch">
                      <span className="tbl__version">{patch.version}</span>
                    </Link>
                  </td>
                  <td className="mono muted">{patch.date || '—'}</td>
                  <td className="num">{patch.hero_change_count || '—'}</td>
                  <td className="num">{patch.item_change_count || '—'}</td>
                  <td>
                    {patch.types.length > 0 ? (
                      <span className="typetags">
                        {patch.types.slice(0, 4).map((entry) => (
                          <PatchTag key={entry.type} type={entry.type} count={entry.count} />
                        ))}
                        {patch.types.length > 4 ? (
                          <span className="mono muted">+{patch.types.length - 4}</span>
                        ) : null}
                      </span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
