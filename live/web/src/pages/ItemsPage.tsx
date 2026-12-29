/**
 * Katalog item - /items
 *
 * Paparan Kad atau Jadual boleh-isih untuk 104 item: kos emas monospaced,
 * laluan binaan (build path) berbentuk cip komponen, pasif unik tersusun,
 * dan sejarah patch setiap item.
 */
import { useMemo, useState } from 'react';

import { ChangeValue, EmptyState, ErrorState, Icon, PatchTag, SafeImg } from '../components/ui';
import type { ArchiveIndex } from '../data/archive';
import { formatNumber } from '../lib/format';
import { Link } from '../router';

interface Props {
  archive: ArchiveIndex | null;
  archiveStatus: 'loading' | 'ready' | 'error';
  archiveError?: string | null;
  reloadArchive?: () => void;
}

type Mode = 'cards' | 'table';
type ItemSort = 'name' | 'price' | 'changes';

function splitBuildPath(raw: string): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(/\s*(?:\+|,|→|->|\|)\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function splitPassive(raw: string): { title: string | null; desc: string } {
  const text = (raw || '').trim();
  const idx = text.indexOf(':');
  if (idx > 0 && idx < 48) {
    return {
      title: text.slice(0, idx).trim(),
      desc: text.slice(idx + 1).trim(),
    };
  }
  return { title: null, desc: text };
}

export function ItemsPage({ archive, archiveStatus, archiveError, reloadArchive }: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [mode, setMode] = useState<Mode>('cards');
  const [sortBy, setSortBy] = useState<ItemSort>('name');
  const [sortDesc, setSortDesc] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const items = archive?.core.items ?? [];

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) if (item.category) set.add(item.category);
    return [...set].sort();
  }, [items]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = items.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!needle) return true;
      return (
        item.item.toLowerCase().includes(needle) ||
        item.category.toLowerCase().includes(needle) ||
        item.build_path.toLowerCase().includes(needle) ||
        item.unique_passives.toLowerCase().includes(needle)
      );
    });
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'price') cmp = (a.price_gold || 0) - (b.price_gold || 0);
      else if (sortBy === 'changes') cmp = (a.change_count || 0) - (b.change_count || 0);
      else cmp = a.item.localeCompare(b.item);
      return sortDesc ? -cmp : cmp;
    });
  }, [items, query, category, sortBy, sortDesc]);

  const toggleSort = (key: ItemSort) => {
    if (sortBy === key) {
      setSortDesc((prev) => !prev);
    } else {
      setSortBy(key);
      setSortDesc(key !== 'name');
    }
  };

  if (archiveStatus === 'loading') {
    return (
      <div className="page page--items">
        <div className="skel skel--strip" aria-hidden="true" />
        <div className="itemgrid" aria-hidden="true">
          {Array.from({ length: 15 }, (_, index) => (
            <div className="skel skel--icard" key={index} />
          ))}
        </div>
        <p className="sr-only" role="status">
          Memuat katalog item…
        </p>
      </div>
    );
  }

  if (archiveStatus === 'error' || !archive) {
    return (
      <div className="page">
        <ErrorState
          title="Data unavailable"
          detail={archiveError ?? 'Katalog item tidak dapat dimuatkan.'}
          onRetry={reloadArchive}
        />
      </div>
    );
  }

  return (
    <div className="page page--items">
      <header className="pagehead">
        <div className="pagehead__text">
          <h1 className="pagehead__title">Katalog Item</h1>
          <p className="pagehead__sub">
            {items.length} rekod item merangkumi kos emas, laluan binaan, pasif unik, dan sejarah perubahan patch.
          </p>
        </div>
      </header>

      <div className="toolbar">
        <div className="toolbar__row">
          <div className="toolbar__search">
            <Icon name="search" size={14} />
            <input
              type="search"
              value={query}
              placeholder="Cari item, build path, atau pasif unik…"
              aria-label="Cari item"
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <select
            value={sortBy}
            aria-label="Urutkan item"
            onChange={(event) => {
              const key = event.target.value as ItemSort;
              setSortBy(key);
              setSortDesc(key !== 'name');
            }}
          >
            <option value="name">Nama</option>
            <option value="price">Kos Emas</option>
            <option value="changes">Perubahan Patch</option>
          </select>

          <div className="toggle" role="group" aria-label="Paparan">
            <button
              type="button"
              className={`toggle__btn${mode === 'cards' ? ' toggle__btn--on' : ''}`}
              onClick={() => setMode('cards')}
            >
              Kad
            </button>
            <button
              type="button"
              className={`toggle__btn${mode === 'table' ? ' toggle__btn--on' : ''}`}
              onClick={() => setMode('table')}
            >
              Jadual
            </button>
          </div>

          <span className="toolbar__count">{filtered.length} item</span>
        </div>

        <div className="toolbar__row toolbar__scroll">
          <button
            type="button"
            className="chip"
            aria-pressed={category === 'all'}
            onClick={() => setCategory('all')}
          >
            Semua
          </button>
          {categories.map((name) => (
            <button
              key={name}
              type="button"
              className="chip"
              aria-pressed={category === name}
              onClick={() => setCategory(name)}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Tiada item yang sepadan"
          detail="Cuba nama lain atau pilih kategori Semua."
          actionLabel="Reset filter"
          onAction={() => {
            setQuery('');
            setCategory('all');
          }}
        />
      ) : mode === 'cards' ? (
        <div className="itemgrid">
          {filtered.map((item) => {
            const expanded = open === item.item;
            const history = archive.itemChangesByItem.get(item.item.toLowerCase()) ?? [];
            const components = splitBuildPath(item.build_path);
            const passive = splitPassive(item.unique_passives);

            return (
              <article className={`icard${expanded ? ' icard--open' : ''}`} key={item.item}>
                <button
                  type="button"
                  className="icard__head"
                  onClick={() => setOpen(expanded ? null : item.item)}
                  aria-expanded={expanded}
                >
                  <span className="icard__img">
                    <SafeImg
                      src={item.image}
                      width={36}
                      height={36}
                      fallbackText={item.item.slice(0, 1).toUpperCase()}
                    />
                  </span>
                  <span className="icard__id">
                    <span className="icard__name">{item.item}</span>
                    <span className="icard__meta">
                      <span>{item.category || '—'}</span>
                      {item.price_gold > 0 ? (
                        <span className="icard__gold">{formatNumber(item.price_gold)}g</span>
                      ) : null}
                    </span>
                    {!expanded && passive.title ? (
                      <span className="icard__passive-preview">{passive.title}</span>
                    ) : null}
                  </span>
                  {item.change_count > 0 ? (
                    <PatchTag type={item.last_change_type} count={item.change_count} />
                  ) : null}
                </button>

                {expanded ? (
                  <div className="icard__body">
                    <dl className="kv">
                      <div>
                        <dt>Kategori</dt>
                        <dd>{item.category || '—'}</dd>
                      </div>
                      <div>
                        <dt>Harga</dt>
                        <dd className="tbl__gold">
                          {item.price_gold > 0 ? `${formatNumber(item.price_gold)} gold` : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt>Build path</dt>
                        <dd>
                          {components.length > 0 ? (
                            <div className="buildpath">
                              {components.map((comp, idx) => (
                                <span key={`${comp}-${idx}`} className="buildpath__chip">
                                  {comp}
                                </span>
                              ))}
                            </div>
                          ) : (
                            '—'
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>Passive unik</dt>
                        <dd>
                          {passive.desc ? (
                            <div className="passivebox">
                              {passive.title ? <span className="passivebox__name">{passive.title}</span> : null}
                              <span className="passivebox__desc">{passive.desc}</span>
                            </div>
                          ) : (
                            '—'
                          )}
                        </dd>
                      </div>
                    </dl>

                    {history.length > 0 ? (
                      <ul className="chglist">
                        {history.map((change, index) => (
                          <li className="chgrow" key={`${change.version}-${index}`}>
                            <PatchTag type={change.change_type} />
                            <Link to={`/patches/${encodeURIComponent(change.version)}`} className="chgrow__version">
                              {change.version}
                            </Link>
                            {change.date ? <span className="chgrow__date">{change.date}</span> : null}
                            <span className="chgrow__detail">{change.detail}</span>
                            {change.old_value || change.new_value ? (
                              <div className="chgrow__change">
                                <ChangeValue
                                  type={change.change_type}
                                  oldValue={change.old_value}
                                  newValue={change.new_value}
                                />
                              </div>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted" style={{ fontSize: '0.74rem', margin: 0 }}>
                        Tiada nota perubahan item ini dalam arkib.
                      </p>
                    )}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="tablewrap">
          <table className="tbl">
            <thead>
              <tr>
                <th aria-sort={sortBy === 'name' ? (sortDesc ? 'descending' : 'ascending') : 'none'}>
                  <button
                    type="button"
                    className={`tbl__sort${sortBy === 'name' ? ' tbl__sort--on' : ''}`}
                    onClick={() => toggleSort('name')}
                  >
                    Item {sortBy === 'name' ? (sortDesc ? '↓' : '↑') : null}
                  </button>
                </th>
                <th>Kategori</th>
                <th className="num" aria-sort={sortBy === 'price' ? (sortDesc ? 'descending' : 'ascending') : 'none'}>
                  <button
                    type="button"
                    className={`tbl__sort${sortBy === 'price' ? ' tbl__sort--on' : ''}`}
                    onClick={() => toggleSort('price')}
                  >
                    Gold {sortBy === 'price' ? (sortDesc ? '↓' : '↑') : null}
                  </button>
                </th>
                <th>Build path</th>
                <th>Passive unik</th>
                <th aria-sort={sortBy === 'changes' ? (sortDesc ? 'descending' : 'ascending') : 'none'}>
                  <button
                    type="button"
                    className={`tbl__sort${sortBy === 'changes' ? ' tbl__sort--on' : ''}`}
                    onClick={() => toggleSort('changes')}
                  >
                    Patch {sortBy === 'changes' ? (sortDesc ? '↓' : '↑') : null}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const passive = splitPassive(item.unique_passives);
                return (
                  <tr key={item.item}>
                    <td style={{ fontWeight: 600, color: 'var(--text)' }}>{item.item}</td>
                    <td className="muted">{item.category || '—'}</td>
                    <td className="num tbl__gold">
                      {item.price_gold > 0 ? formatNumber(item.price_gold) : '—'}
                    </td>
                    <td className="muted">{item.build_path || '—'}</td>
                    <td className="muted" style={{ maxWidth: 280 }}>
                      {passive.title ? (
                        <strong style={{ color: 'var(--archive)', fontWeight: 600 }}>{passive.title}: </strong>
                      ) : null}
                      {passive.desc || '—'}
                    </td>
                    <td>
                      {item.change_count > 0 ? (
                        <span className="typetags">
                          <PatchTag type={item.last_change_type} />
                          <Link to={`/patches/${encodeURIComponent(item.last_change_version)}`} className="tbl__patch">
                            {item.last_change_version}
                          </Link>
                        </span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
