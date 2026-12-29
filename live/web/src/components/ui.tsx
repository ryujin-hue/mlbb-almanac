/**
 * Komponen UI asas MLBB Almanac.
 *
 * Semua visual di laman ini dibina daripada token yang sama (lihat
 * styles.css): satu palet, satu tipografi, satu struktur jadual.
 */
import { useEffect, useState, type ReactNode } from 'react';

import { formatPercent } from '../lib/format';

// ------------------------------------------------------------------- ikon

export type IconName =
  | 'warning'
  | 'info'
  | 'search'
  | 'close'
  | 'check'
  | 'filter'
  | 'arrow-up'
  | 'arrow-down';

export function Icon({
  name,
  size = 14,
  className,
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  const props = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    width: size,
    height: size,
    className,
    'aria-hidden': true,
  };

  switch (name) {
    case 'warning':
      return (
        <svg {...props}>
          <path d="M12 4 3 20h18L12 4z" />
          <path d="M12 10v4M12 17h.01" />
        </svg>
      );
    case 'info':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8h.01" />
        </svg>
      );
    case 'search':
      return (
        <svg {...props}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      );
    case 'close':
      return (
        <svg {...props}>
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      );
    case 'check':
      return (
        <svg {...props}>
          <path d="m5 12 4 4L19 7" />
        </svg>
      );
    case 'filter':
      return (
        <svg {...props}>
          <path d="M4 6h16M7 12h10M10 18h4" />
        </svg>
      );
    case 'arrow-up':
      return (
        <svg {...props}>
          <path d="M12 19V5M6 11l6-6 6 6" />
        </svg>
      );
    case 'arrow-down':
      return (
        <svg {...props}>
          <path d="M12 5v14M6 13l6 6 6-6" />
        </svg>
      );
  }
}

// ------------------------------------------------------------------- patch

export type PatchType = 'NEW' | 'BUFF' | 'NERF' | 'REWORK' | 'ADJUST';

/** Normalkan jenis perubahan arkib kepada lima jenis yang konsisten. */
export function normalizePatchType(raw: string): PatchType {
  const key = (raw || '').toUpperCase();
  if (key.includes('NEW') || key === 'ADDED') return 'NEW';
  if (key.includes('BUFF')) return 'BUFF';
  if (key.includes('NERF')) return 'NERF';
  if (key.includes('REWORK') || key.includes('REVAMP')) return 'REWORK';
  return 'ADJUST';
}

export function PatchTag({ type, count }: { type: string; count?: number }) {
  const kind = normalizePatchType(type);
  return (
    <span className="ptag" data-kind={kind}>
      {kind}
      {typeof count === 'number' && count > 0 ? <span className="ptag__count">{count}</span> : null}
    </span>
  );
}

/**
 * Perbandingan nilai lama -> baharu mengikut jenis perubahan (BUFF/NERF/REWORK/ADJUST/NEW).
 * Tanpa latar belakang silau: hanya garis sisi 2px dan warna teks semantik.
 */
export function ChangeValue({
  type,
  oldValue,
  newValue,
}: {
  type: string;
  oldValue?: string | null;
  newValue?: string | null;
}) {
  const hasOld = Boolean(oldValue && oldValue.trim());
  const hasNew = Boolean(newValue && newValue.trim());
  if (!hasOld && !hasNew) return <span className="muted">—</span>;

  const kind = normalizePatchType(type);
  return (
    <div className="chgdiff" data-kind={kind}>
      {hasOld ? <span className="chgdiff__old">{oldValue}</span> : null}
      {hasOld && hasNew ? (
        <span className="chgdiff__arrow" aria-hidden="true">
          →
        </span>
      ) : null}
      {hasNew ? <span className="chgdiff__new">{newValue}</span> : null}
    </div>
  );
}

/**
 * Tag UNVERIFIED.
 *
 * Arkib menanda nilai yang tidak dapat disahkan silang secara in-band.
 * UI mesti tetap tunjukkannya.
 */
export function UnverifiedTag({ label = 'UNVERIFIED' }: { label?: string }) {
  return (
    <span
      className="unverified"
      title="Nilai ini tidak dapat disahkan silang oleh sumber kedua."
    >
      {label}
    </span>
  );
}

// ------------------------------------------------------------------- delta

/** Nilai bertanda dengan 1 desimal: "+3,4" / "-3,4". */
export function formatDelta(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const text = Math.abs(value).toLocaleString('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  if (value > 0) return `+${text}`;
  if (value < 0) return `-${text}`;
  return text;
}

export function Delta({ value, suffix }: { value: number | null | undefined; suffix?: string }) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className="delta delta--flat">—</span>;
  }
  const direction = value > 0 ? 'up' : value < 0 ? 'down' : 'flat';
  return (
    <span className={`delta delta--${direction}`}>
      {formatDelta(value)}
      {suffix ?? ''}
    </span>
  );
}

// -------------------------------------------------------------------- tier

export function TierBadge({ tier }: { tier: string | null | undefined }) {
  if (!tier) return <span className="tier tier--none">—</span>;
  const key = tier.trim();
  return (
    <span className="tier" data-tier={key}>
      {key}
    </span>
  );
}

// ---------------------------------------------------------------- portrait

const ROLE_COLORS: Record<string, string> = {
  fighter: '#D98262',
  tank: '#6B9BD4',
  assassin: '#A984D6',
  mage: '#4CBDC9',
  marksman: '#D4A843',
  support: '#68B692',
};

function roleColor(roles: readonly string[] | undefined): string {
  const first = roles?.[0]?.toLowerCase() ?? '';
  return ROLE_COLORS[first] ?? '#8A97B0';
}

/**
 * Imej selamat dengan nisbah aspek terpelihara (tiada CLS) dan fallback bersih
 * apabila URL tiada atau gagal dimuat.
 */
export function SafeImg({
  src,
  alt = '',
  width,
  height,
  className = '',
  fallbackText,
  referrerPolicy,
  hideOnError = false,
}: {
  src?: string | null | undefined;
  alt?: string;
  width: number;
  height: number;
  className?: string;
  fallbackText?: string;
  referrerPolicy?: 'no-referrer';
  hideOnError?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    if (hideOnError) return null;
    return (
      <span
        className={`safeimg safeimg--fallback ${className}`.trim()}
        style={{ width, height, aspectRatio: `${width} / ${height}` }}
        aria-hidden="true"
      >
        {fallbackText ?? ''}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
      referrerPolicy={referrerPolicy}
      className={`safeimg ${className}`.trim()}
      style={{ aspectRatio: `${width} / ${height}` }}
      onError={() => setFailed(true)}
    />
  );
}

/**
 * Potret hero. Kalau imej tiada (atau gagal dimuat), tunjuk inisial dengan
 * blok warna role dan tiada ikon imej rosak.
 */
export function Portrait({
  name,
  iconUrl,
  portraitUrl,
  roles,
  size = 40,
}: {
  name: string;
  iconUrl?: string | null | undefined;
  portraitUrl?: string | null | undefined;
  roles?: readonly string[] | undefined;
  size?: number;
}) {
  const color = roleColor(roles);
  const initial = (name || '?').trim().charAt(0).toUpperCase();
  const src = iconUrl ?? portraitUrl ?? null;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <span
      className="portrait"
      style={{ width: size, height: size, aspectRatio: '1 / 1', ['--role' as string]: color }}
      aria-hidden="true"
    >
      <span className="portrait__fallback">{initial}</span>
      {src && !failed ? (
        <img
          className="portrait__img"
          src={src}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : null}
    </span>
  );
}

// ------------------------------------------------------------------- sheet

/**
 * Panel luar (drawer desktop, bottom sheet mobile).
 * Tutup dengan ESC atau klik latar.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  side = 'right',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  side?: 'right' | 'bottom';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="sheet" data-side={side} role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="sheet__backdrop" onClick={onClose} aria-label="Tutup" />
      <div className="sheet__panel">
        <div className="sheet__head">
          <h2 className="sheet__title">{title}</h2>
          <button type="button" className="sheet__close" onClick={onClose} aria-label="Tutup">
            <Icon name="close" size={14} />
          </button>
        </div>
        <div className="sheet__body">{children}</div>
      </div>
    </div>
  );
}

// -------------------------------------------------------------- empty state

export function EmptyState({
  title,
  detail,
  actionLabel,
  onAction,
}: {
  title: string;
  detail?: string;
  /** Label butang pemulihan (contoh "Reset filter"). */
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="empty">
      <p className="empty__title">{title}</p>
      {detail ? <p className="empty__detail">{detail}</p> : null}
      {actionLabel && onAction ? (
        <button type="button" className="btn btn--sm btn--primary" onClick={onAction}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Keadaan ralat: "Data unavailable" + sebab, sumber jika ada, masa kemas kini,
 * dan butang cuba lagi.
 */
export function ErrorState({
  title = 'Data unavailable',
  detail,
  onRetry,
  source,
  sourceUrl,
  lastUpdated,
}: {
  title?: string;
  detail?: string | null | undefined;
  onRetry?: (() => void) | undefined;
  source?: string | null | undefined;
  sourceUrl?: string | null | undefined;
  lastUpdated?: string | null | undefined;
}) {
  return (
    <div className="empty empty--error">
      <p className="empty__title">{title}</p>
      {detail ? <p className="empty__detail">{detail}</p> : null}
      {source ? (
        <p className="empty__detail">
          Sumber:{' '}
          {sourceUrl ? (
            <a href={sourceUrl} target="_blank" rel="noreferrer noopener">
              {source}
            </a>
          ) : (
            source
          )}
        </p>
      ) : null}
      {lastUpdated ? (
        <p className="empty__detail">Kemaskini terakhir: {lastUpdated}</p>
      ) : null}
      {onRetry ? (
        <button type="button" className="btn btn--sm" onClick={onRetry}>
          Cuba lagi
        </button>
      ) : null}
    </div>
  );
}

/**
 * Keadaan memuat (skeleton).
 */
export function StateBlock({
  label,
  rows = 3,
}: {
  label: string;
  rows?: number;
}) {
  return (
    <div className="stateblock" role="status" aria-live="polite">
      <p className="stateblock__label">{label}</p>
      {Array.from({ length: rows }, (_, index) => (
        <div className="stateblock__row" key={index}>
          <span className="stateblock__bar stateblock__bar--wide" />
          <span className="stateblock__bar" />
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ blocks

export function Panel({
  title,
  hint,
  action,
  children,
  className,
}: {
  title?: string;
  hint?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel${className ? ` ${className}` : ''}`}>
      {title ? (
        <div className="panel__head">
          <h2 className="panel__title">{title}</h2>
          {hint ? <span className="panel__hint">{hint}</span> : null}
          {action ? <span className="panel__action">{action}</span> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  note,
  accent,
  bordered,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  accent?: 'live' | 'archive' | 'rise' | 'fall';
  bordered?: boolean;
}) {
  const toneClass = bordered && accent ? ` stat--${accent}` : '';
  return (
    <div className={`stat${toneClass}`}>
      <div className="stat__label">{label}</div>
      <div className="stat__value" data-accent={accent}>
        {value}
      </div>
      {note ? <div className="stat__note">{note}</div> : null}
    </div>
  );
}

export { formatPercent };
