/**
 * Detail patch - /patches/:version
 *
 * Tiga seksyen: Hero | Item | System.
 * Perbandingan nilai lama vs baharu diwarnakan tepat mengikut jenis perubahan
 * (BUFF hijau, NERF merah, REWORK/ADJUST emas, NEW cyan) tanpa latar silau.
 */
import { useMemo, useState } from 'react';

import { ChangeValue, EmptyState, ErrorState, PatchTag, normalizePatchType } from '../components/ui';
import { useAlmanac } from '../data/AlmanacContext';
import { heroSlug, type ArchiveIndex } from '../data/archive';
import { Link } from '../router';

interface Props {
  version: string;
  archive: ArchiveIndex | null;
  archiveStatus: 'loading' | 'ready' | 'error';
  archiveError?: string | null;
  reloadArchive?: () => void;
}

type Section = 'heroes' | 'items' | 'system';

function rowToneClass(rawType: string): string {
  const kind = normalizePatchType(rawType);
  if (kind === 'BUFF') return 'tbl__row--buff';
  if (kind === 'NERF') return 'tbl__row--nerf';
  if (kind === 'REWORK') return 'tbl__row--rework';
  if (kind === 'NEW') return 'tbl__row--new';
  return '';
}

export function PatchDetailPage({
  version,
  archive,
  archiveStatus,
  archiveError,
  reloadArchive,
}: Props) {
  const { patchNotes } = useAlmanac();
  const [section, setSection] = useState<Section>('heroes');

  const patch = useMemo(
    () => archive?.core.patches.find((entry) => entry.version === version) ?? null,
    [archive, version]
  );

  const changes = useMemo(
    () => archive?.changesByVersion.get(version) ?? { heroes: [], items: [] },
    [archive, version]
  );

  const systems = useMemo(() => archive?.systemsByVersion.get(version) ?? [], [archive, version]);

  const breakdown = useMemo(() => {
    const list = section === 'items' ? changes.items : changes.heroes;
    let buffs = 0;
    let nerfs = 0;
    let reworks = 0;
    let adjusts = 0;
    for (const item of list) {
      const kind = normalizePatchType(item.change_type);
      if (kind === 'BUFF') buffs += 1;
      else if (kind === 'NERF') nerfs += 1;
      else if (kind === 'REWORK') reworks += 1;
      else adjusts += 1;
    }
    return { buffs, nerfs, reworks, adjusts };
  }, [changes, section]);

  if (archiveStatus === 'loading') {
    return (
      <div className="page page--patchdetail">
        <div className="skel skel--strip" aria-hidden="true" />
        <div className="skel skel--card" style={{ height: 74 }} aria-hidden="true" />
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

  if (!patch) {
    return (
      <div className="page">
        <EmptyState
          title="Versi patch tidak dijumpai"
          detail={`Tiada rekod untuk versi ${version}.`}
        />
        <Link to="/patches" className="backlink">
          ← Kembali ke senarai patch
        </Link>
      </div>
    );
  }

  const heroCount = changes.heroes.length;
  const itemCount = changes.items.length;

  const relatedNote =
    patchNotes?.articles.find((article) => article.version === patch.version) ?? null;

  return (
    <div className="page page--patchdetail">
      <Link to="/patches" className="backlink">
        ← Kembali ke senarai patch
      </Link>

      <header className="patchhead">
        <div>
          <h1 className="patchhead__version">{patch.version}</h1>
          <div className="patchhead__date">{patch.date || '—'}</div>
        </div>
        <div className="patchhead__counts">
          <span className="chip chip--tiny">{heroCount} hero</span>
          <span className="chip chip--tiny">{itemCount} item</span>
          <span className="chip chip--tiny">{systems.length} sistem</span>
        </div>
      </header>

      {relatedNote ? (
        <div className="patchnote-link">
          <span className="patchnote-link__label">Bacaan patch</span>
          <a href={relatedNote.url} target="_blank" rel="noreferrer noopener">
            {relatedNote.title}
          </a>
          <span className="patchnote-link__src">MLBB Hub</span>
        </div>
      ) : null}

      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={section === 'heroes'}
          className={`tabs__btn${section === 'heroes' ? ' tabs__btn--on' : ''}`}
          onClick={() => setSection('heroes')}
        >
          Hero
          {heroCount > 0 ? <span className="tabs__count">{heroCount}</span> : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'items'}
          className={`tabs__btn${section === 'items' ? ' tabs__btn--on' : ''}`}
          onClick={() => setSection('items')}
        >
          Item
          {itemCount > 0 ? <span className="tabs__count">{itemCount}</span> : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'system'}
          className={`tabs__btn${section === 'system' ? ' tabs__btn--on' : ''}`}
          onClick={() => setSection('system')}
        >
          System
          {systems.length > 0 ? <span className="tabs__count">{systems.length}</span> : null}
        </button>
      </div>

      {section !== 'system' && (breakdown.buffs + breakdown.nerfs + breakdown.reworks + breakdown.adjusts) > 0 ? (
        <div className="typetags" aria-label="Ringkasan jenis perubahan">
          {breakdown.buffs > 0 ? <PatchTag type="BUFF" count={breakdown.buffs} /> : null}
          {breakdown.nerfs > 0 ? <PatchTag type="NERF" count={breakdown.nerfs} /> : null}
          {breakdown.reworks > 0 ? <PatchTag type="REWORK" count={breakdown.reworks} /> : null}
          {breakdown.adjusts > 0 ? <PatchTag type="ADJUST" count={breakdown.adjusts} /> : null}
        </div>
      ) : null}

      {section === 'heroes' ? (
        changes.heroes.length === 0 ? (
          <EmptyState title="Tiada perubahan hero" detail="Arkib tidak menyenaraikan hero untuk patch ini." />
        ) : (
          <div className="tablewrap">
            <table className="tbl tbl--patch">
              <colgroup>
                <col className="col-hero" />
                <col className="col-type" />
                <col className="col-summary" />
                <col className="col-oldnew" />
              </colgroup>
              <thead>
                <tr>
                  <th>Hero</th>
                  <th>Jenis</th>
                  <th>Ringkasan</th>
                  <th>Lama → Baru</th>
                </tr>
              </thead>
              <tbody>
                {changes.heroes.map((change, index) => (
                  <tr key={`${change.hero}-${index}`} className={rowToneClass(change.change_type)}>
                    <td>
                      <Link to={`/heroes/${encodeURIComponent(heroSlug(change.hero))}`} className="tbl__patch">
                        {change.hero}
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
        )
      ) : null}

      {section === 'items' ? (
        changes.items.length === 0 ? (
          <EmptyState title="Tiada perubahan item" detail="Arkib tidak menyenaraikan item untuk patch ini." />
        ) : (
          <div className="tablewrap">
            <table className="tbl tbl--patch">
              <colgroup>
                <col className="col-hero" />
                <col className="col-type" />
                <col className="col-summary" />
                <col className="col-oldnew" />
              </colgroup>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Jenis</th>
                  <th>Ringkasan</th>
                  <th>Lama → Baru</th>
                </tr>
              </thead>
              <tbody>
                {changes.items.map((change, index) => (
                  <tr key={`${change.item}-${index}`} className={rowToneClass(change.change_type)}>
                    <td>
                      <Link to="/items" className="tbl__patch">
                        {change.item}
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
        )
      ) : null}

      {section === 'system' ? (
        systems.length === 0 ? (
          <EmptyState
            title="Tiada nota sistem"
            detail="Arkib tidak menyenaraikan perubahan sistem untuk patch ini."
          />
        ) : (
          <ul className="syslist">
            {systems.map((note, index) => (
              <li className="sysrow" key={`${note.aspect}-${index}`}>
                <div className="sysrow__head">
                  <span className="sysrow__system">{note.system}</span>
                  <span className="sysrow__aspect">{note.aspect}</span>
                </div>
                <div className="sysrow__detail">{note.detail}</div>
                {note.source ? (
                  <a className="sysrow__source" href={note.source} target="_blank" rel="noreferrer noopener">
                    sumber ↗
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}
