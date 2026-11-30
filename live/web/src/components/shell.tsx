/**
 * Shell aplikasi: navigasi atas (desktop) dan bawah (mobile).
 *
 * Susunan: Heroes dulu, Meta kemudian - senarai hero ialah kerja harian,
 * ringkasan meta adalah rujukan.
 *
 * Desktop  : MLBB ALMANAC | Heroes Meta Movers Patches Patch Notes Items
 *            Draft Data
 * Mobile   : bar bawah Heroes | Meta | Movers | Patches | More (Patch Notes,
 *            Items, Draft, Data)
 */
import { useEffect, useState } from 'react';

import { Link, usePath } from '../router';
import { Sheet } from './ui';

export const NAV_ITEMS = [
  { path: '/heroes', label: 'Heroes' },
  { path: '/meta', label: 'Meta' },
  { path: '/movers', label: 'Movers' },
  { path: '/patches', label: 'Patches' },
  { path: '/patch-notes', label: 'Patch Notes' },
  { path: '/items', label: 'Items' },
  { path: '/draft', label: 'Draft' },
  { path: '/builder', label: 'Builder' },
  { path: '/compare', label: 'Compare' },
  { path: '/data', label: 'Data' },
] as const;

/**
 * Dock mobile: 5 slot sahaja - empat laluan utama + "More".
 * Tanpa ini, 10 laluan pada bar bawah menjadi berselerak dan sukar diketik.
 */
const DOCK_ITEMS = [
  { path: '/heroes', label: 'Heroes', icon: 'heroes' },
  { path: '/meta', label: 'Meta', icon: 'meta' },
  { path: '/draft', label: 'Draft', icon: 'draft' },
  { path: '/builder', label: 'Builder', icon: 'builder' },
] as const;

/** Item yang hanya muncul dalam drawer "More". */
const MORE_ITEMS = NAV_ITEMS.filter(
  (item) =>
    item.path === '/movers' ||
    item.path === '/patches' ||
    item.path === '/patch-notes' ||
    item.path === '/items' ||
    item.path === '/compare' ||
    item.path === '/data'
);

export const FOCUS_SEARCH_EVENT = 'almanac:focus-search';

/** Ikon dock - garis ringkas, seragam 24x24. */
function DockIcon({ name }: { name: string }) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    width: 22,
    height: 22,
    'aria-hidden': true,
  };
  if (name === 'heroes') {
    return (
      <svg {...common}>
        <path d="M12 3.5 20 8v8l-8 4.5L4 16V8z" />
        <path d="M12 3.5v17M4 8l8 4.5L20 8" />
      </svg>
    );
  }
  if (name === 'meta') {
    return (
      <svg {...common}>
        <path d="M4 19V9M10 19V5M16 19v-7M22 19H2" />
      </svg>
    );
  }
  if (name === 'draft') {
    return (
      <svg {...common}>
        <rect x="3" y="4" width="7" height="7" rx="1.5" />
        <rect x="14" y="13" width="7" height="7" rx="1.5" />
        <path d="M13.5 7.5h7M10 16.5H3" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M4 7h16l-6.5 7.5V20l-3-1.8v-3.7z" />
    </svg>
  );
}

/**
 * Jenama: wordmark origami "MLBB-A" (emas & perak, lipatan kertas).
 * Varian lutsinar supaya duduk terus pada latar gelap tanpa kotak.
 */
function Brand() {
  return (
    <Link to="/heroes" className="brand">
      <img
        className="brand__logo"
        src="/brand/mlbb-a-transparent.svg"
        alt="MLBB Almanac"
        width="125"
        height="38"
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
      ? path === '/' || path === '/heroes'
      : path === target || path.startsWith(`${target}/`);

  return (
    <header className="topbar">
      <Brand />

      <nav className="topnav" aria-label="Navigasi utama">
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.path}
            to={item.path}
            className={`topnav__link${isActive(item.path) ? ' topnav__link--on' : ''}`}
            aria-current={isActive(item.path) ? 'page' : undefined}
          >
            {item.label}
          </Link>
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
          onClick={() => {
            window.dispatchEvent(new Event(FOCUS_SEARCH_EVENT));
            if (!window.location.pathname.startsWith('/heroes') && window.location.pathname !== '/') {
              window.history.pushState({}, '', '/heroes');
              window.dispatchEvent(new Event('almanac:navigate'));
            }
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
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
      ? path === '/' || path === '/heroes'
      : path === target || path.startsWith(`${target}/`);

  const moreActive = MORE_ITEMS.some((item) => isActive(item.path));

  return (
    <>
      <nav className="dock" aria-label="Navigasi utama">
        {DOCK_ITEMS.map((item) => (
          <Link
            key={item.path}
            to={item.path}
            className={`dock__item${isActive(item.path) ? ' dock__item--on' : ''}`}
            aria-current={isActive(item.path) ? 'page' : undefined}
          >
            <span className="dock__icon">
              <DockIcon name={item.icon} />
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
              strokeWidth={1.8}
              strokeLinecap="round"
              width={22}
              height={22}
              aria-hidden="true"
            >
              <circle cx="5" cy="12" r="1.4" />
              <circle cx="12" cy="12" r="1.4" />
              <circle cx="19" cy="12" r="1.4" />
            </svg>
          </span>
          More
        </button>
      </nav>

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="Lagi" side="bottom">
        <nav className="drawer__grid" aria-label="Lagi">
          {MORE_ITEMS.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className={`drawer__item${isActive(item.path) ? ' drawer__item--on' : ''}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </Sheet>
    </>
  );
}
