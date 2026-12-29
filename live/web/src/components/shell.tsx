/**
 * Shell aplikasi: navigasi atas (desktop) dan bawah (mobile).
 *
 * Hierarki informasi berpusat pada ensiklopedia MLBB Almanac:
 *   Desktop : MLBB-A | Heroes Meta Movers | Patches Patch Notes Advance Server | Items Data
 *   Mobile  : dock 5 slot: Heroes | Meta | Advance | Items | More
 *             (drawer More: Movers, Patches, Patch Notes, Data — grid 2×2 seimbang)
 */
import { useEffect, useState } from 'react';

import { Link, usePath } from '../router';
import { Icon, Sheet } from './ui';

export const NAV_ITEMS = [
  { path: '/heroes', label: 'Heroes' },
  { path: '/meta', label: 'Meta' },
  { path: '/movers', label: 'Movers' },
  { path: '/patches', label: 'Patches' },
  { path: '/patch-notes', label: 'Patch Notes' },
  { path: '/advance-server', label: 'Advance Server' },
  { path: '/items', label: 'Items' },
  { path: '/skins', label: 'Skins' },
  { path: '/data', label: 'Data' },
] as const;

type NavPath = (typeof NAV_ITEMS)[number]['path'];

const NAV_GROUPS: readonly {
  id: string;
  gold?: boolean;
  items: readonly { path: NavPath; label: string }[];
}[] = [
  {
    id: 'live',
    items: [
      { path: '/heroes', label: 'Heroes' },
      { path: '/meta', label: 'Meta' },
      { path: '/movers', label: 'Movers' },
    ],
  },
  {
    id: 'patches',
    gold: true,
    items: [
      { path: '/patches', label: 'Patches' },
      { path: '/patch-notes', label: 'Patch Notes' },
      { path: '/advance-server', label: 'Advance Server' },
    ],
  },
  {
    id: 'reference',
    items: [
      { path: '/items', label: 'Items' },
      { path: '/skins', label: 'Skins' },
      { path: '/data', label: 'Data' },
    ],
  },
];

/** Dock mobile: 5 slot seimbang — empat laluan teras + "More". */
const DOCK_ITEMS = [
  { path: '/heroes', label: 'Heroes', icon: 'heroes' },
  { path: '/meta', label: 'Meta', icon: 'meta' },
  { path: '/advance-server', label: 'Advance', icon: 'advance', gold: true },
  { path: '/items', label: 'Items', icon: 'items', gold: true },
] as const;

/** Item sekunder dalam drawer "More". */
const MORE_ITEMS = NAV_ITEMS.filter(
  (item) =>
    item.path === '/movers' ||
    item.path === '/patches' ||
    item.path === '/patch-notes' ||
    item.path === '/skins' ||
    item.path === '/data'
);

export const FOCUS_SEARCH_EVENT = 'almanac:focus-search';

/** Ikon navigasi — garis geometrik seragam. */
function NavIcon({ name, size = 20 }: { name: string; size?: number }) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    width: size,
    height: size,
    'aria-hidden': true,
  };
  switch (name) {
    case 'heroes':
      return (
        <svg {...common}>
          <path d="M12 3.5 20 8v8l-8 4.5L4 16V8z" />
          <path d="M12 3.5v17M4 8l8 4.5L20 8" />
        </svg>
      );
    case 'meta':
      return (
        <svg {...common}>
          <path d="M4 19V9M10 19V5M16 19v-7M21 19H3" />
        </svg>
      );
    case 'advance':
    case '/advance-server':
      return (
        <svg {...common}>
          <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.75 3h10.5A2 2 0 0 0 19 18l-5-9V3" />
          <path d="M7.5 15h9" />
        </svg>
      );
    case 'patches':
    case '/patches':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="1.5" />
          <path d="M8 9h8M8 13h8M8 17h5" />
        </svg>
      );
    case 'items':
    case '/items':
      return (
        <svg {...common}>
          <path d="M12 3 20 7.5 12 12 4 7.5 12 3z" />
          <path d="m4 12 8 4.5 8-4.5M4 16.5 12 21l8-4.5" />
        </svg>
      );
    case '/movers':
      return (
        <svg {...common}>
          <path d="m4 17 6-6 4 4 6-7" />
          <path d="M15 8h5v5" />
        </svg>
      );
    case '/patch-notes':
      return (
        <svg {...common}>
          <path d="M6 4h9l4 4v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
          <path d="M14 4v5h5M8 13h8M8 17h6" />
        </svg>
      );
    case '/skins':
      return (
        <svg {...common}>
          <path d="M12 3l2.6 5.3L20.5 9l-4.2 4.1 1 5.9L12 16.2 6.7 19l1-5.9L3.5 9l5.9-.7z" />
        </svg>
      );
    case '/data':
    default:
      return (
        <svg {...common}>
          <ellipse cx="12" cy="6" rx="7" ry="3" />
          <path d="M5 6v6c0 1.66 3.13 3 7 3s7-1.34 7-3V6M5 12v6c0 1.66 3.13 3 7 3s7-1.34 7-3v-6" />
        </svg>
      );
  }
}

/**
 * Jenama: emblem perisai-codex "A" + wordmark "MLBB ALMANAC" (emas & obsidian).
 * Varian lutsinar supaya duduk terus pada latar gelap tanpa kotak.
 */
function Brand() {
  return (
    <Link to="/heroes" className="brand">
      <img
        className="brand__logo"
        src="/brand/mlbb-a-transparent.svg"
        alt="MLBB Almanac"
        width="104"
        height="34"
      />
    </Link>
  );
}

export function TopNav({
  statusLabel,
  statusTone,
}: {
  statusLabel: string;
  statusTone: 'live' | 'stale' | 'error';
}) {
  const path = usePath();

  const isActive = (target: string) =>
    target === '/heroes'
      ? path === '/' || path === '/heroes' || path.startsWith('/heroes/')
      : path === target || path.startsWith(`${target}/`);

  return (
    <header className="topbar">
      <Brand />

      <nav className="topnav" aria-label="Navigasi utama">
        {NAV_GROUPS.map((group, groupIndex) => (
          <div className="topnav__group" key={group.id}>
            {groupIndex > 0 ? <span className="topnav__sep" aria-hidden="true" /> : null}
            {group.items.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className={`topnav__link${group.gold ? ' topnav__link--gold' : ''}${
                  isActive(item.path) ? ' topnav__link--on' : ''
                }`}
                aria-current={isActive(item.path) ? 'page' : undefined}
              >
                {item.label}
              </Link>
            ))}
          </div>
        ))}
      </nav>

      <div className="topbar__right">
        <span className={`pill pill--${statusTone}`}>
          <span className="pill__dot" aria-hidden="true" />
          {statusLabel}
        </span>
        <button
          type="button"
          className="iconbtn"
          aria-label="Cari hero"
          title="Cari hero"
          onClick={() => {
            window.dispatchEvent(new Event(FOCUS_SEARCH_EVENT));
            if (!window.location.pathname.startsWith('/heroes') && window.location.pathname !== '/') {
              window.history.pushState({}, '', '/heroes');
              window.dispatchEvent(new Event('almanac:navigate'));
            }
          }}
        >
          <Icon name="search" size={15} />
        </button>
      </div>
    </header>
  );
}

export function BottomNav() {
  const path = usePath();
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    setMoreOpen(false);
  }, [path]);

  const isActive = (target: string) =>
    target === '/heroes'
      ? path === '/' || path === '/heroes' || path.startsWith('/heroes/')
      : path === target || path.startsWith(`${target}/`);

  const moreActive = MORE_ITEMS.some((item) => isActive(item.path));

  return (
    <>
      <nav className="dock" aria-label="Navigasi utama">
        {DOCK_ITEMS.map((item) => (
          <Link
            key={item.path}
            to={item.path}
            className={`dock__item${'gold' in item && item.gold ? ' dock__item--gold' : ''}${
              isActive(item.path) ? ' dock__item--on' : ''
            }`}
            aria-current={isActive(item.path) ? 'page' : undefined}
          >
            <span className="dock__icon">
              <NavIcon name={item.icon} size={19} />
            </span>
            {item.label}
          </Link>
        ))}
        <button
          type="button"
          className={`dock__item${moreActive ? ' dock__item--on' : ''}`}
          onClick={() => setMoreOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
        >
          <span className="dock__icon">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.9}
              strokeLinecap="round"
              width={19}
              height={19}
              aria-hidden="true"
            >
              <circle cx="5" cy="12" r="1.4" fill="currentColor" />
              <circle cx="12" cy="12" r="1.4" fill="currentColor" />
              <circle cx="19" cy="12" r="1.4" fill="currentColor" />
            </svg>
          </span>
          More
        </button>
      </nav>

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="Menu Lainnya" side="bottom">
        <nav className="drawer__grid" aria-label="Menu lainnya">
          {MORE_ITEMS.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className={`drawer__item${isActive(item.path) ? ' drawer__item--on' : ''}`}
            >
              <span className="drawer__icon">
                <NavIcon name={item.path} size={17} />
              </span>
              {item.label}
            </Link>
          ))}
        </nav>
      </Sheet>
    </>
  );
}
