/**
 * Butang "Share / Preview Card" + pratonton kad OG.
 *
 * Setiap halaman yang ada kad PNG (hero, draf, builder) boleh dikongsi
 * dengan satu ketikan. Kad itu sendiri ialah PNG 1200x630 yang dijana
 * Pages Function - jadi siapa sahaja yang membuka pautan nampak kad yang
 * sama seperti pratonton.
 *
 * Tiga langkah:
 *   1. Preview  - buka modal, tunjuk PNG sebenar.
 *   2. Share    - Web Share API dengan fail PNG (fallback: teks + URL).
 *   3. Fallback - salin pautan ke clipboard, dengan toast pengesahan.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface ShareCardProps {
  /** URL kad PNG - relatif kepada origin laman. */
  cardUrl: string;
  /** Tajuk yang dipaparkan dalam dialog kongsi. */
  title: string;
  /** Teks ringkas untuk kongsi (teks + URL). */
  text?: string;
  /** URL halaman yang dikongsi. Defaults kepada URL semasa. */
  shareUrl?: string;
  /** Label butang. */
  label?: string;
}

/** Semak sokongan Web Share dengan fail. */
function canShareFiles(files: File[]): boolean {
  if (typeof navigator === 'undefined') return false;
  const share = navigator as Navigator & {
    canShare?: (data: { files: File[] }) => boolean;
  };
  if (typeof share.canShare !== 'function') return false;
  try {
    return share.canShare({ files });
  } catch {
    return false;
  }
}

export function ShareCard({
  cardUrl,
  title,
  text,
  shareUrl,
  label = 'Share / Preview Card',
}: ShareCardProps) {
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const absoluteUrl = useCallback((): string => {
    const base = shareUrl ?? (typeof window !== 'undefined' ? window.location.href : '');
    if (base.startsWith('http')) return base;
    if (typeof window === 'undefined') return base;
    return new URL(base, window.location.origin).toString();
  }, [shareUrl]);

  const flash = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Tutup dengan Escape - modal mest boleh ditutup tanpa tetikus.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const copyLink = useCallback(async () => {
    const url = absoluteUrl();
    try {
      await navigator.clipboard.writeText(url);
      flash('Pautan kad disalin');
    } catch {
      // Clipboard API mungkin disekat (tanpa HTTPS / tanpa izin).
      flash(`Salin secara manual: ${url}`);
    }
  }, [absoluteUrl, flash]);

  const share = useCallback(async () => {
    const url = absoluteUrl();
    setBusy(true);
    try {
      const response = await fetch(cardUrl);
      if (response.ok) {
        const blob = await response.blob();
        const file = new File([blob], 'mlbb-almanac-card.png', { type: 'image/png' });
        if (canShareFiles([file])) {
          await navigator.share({
            files: [file],
            title,
            text: text ?? title,
            url,
          });
          return;
        }
      }
      if (typeof navigator.share === 'function') {
        await navigator.share({ title, text: text ?? title, url });
        return;
      }
      await copyLink();
    } catch (error) {
      // Pengguna membatalkan dialog kongsi - itu bukan ralat.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      await copyLink();
    } finally {
      setBusy(false);
    }
  }, [absoluteUrl, cardUrl, copyLink, text, title]);

  const download = useCallback(() => {
    const anchor = document.createElement('a');
    anchor.href = cardUrl;
    anchor.download = 'mlbb-almanac-card.png';
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    flash('Kad dimuat turun');
  }, [cardUrl, flash]);

  return (
    <>
      <button
        type="button"
        className="sharebtn"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          width={16}
          height={16}
          aria-hidden="true"
        >
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" />
        </svg>
        {label}
      </button>

      {open ? (
        <div
          className="modal"
          role="dialog"
          aria-modal="true"
          aria-label={`Pratonton kad ${title}`}
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="modal__panel" ref={dialogRef}>
            <div className="modal__head">
              <h2 className="modal__title">Pratonton kad</h2>
              <button
                type="button"
                className="iconbtn"
                aria-label="Tutup"
                onClick={() => setOpen(false)}
              >
                ✕
              </button>
            </div>

            <img
              className="modal__img"
              src={cardUrl}
              alt={`Kad dikongsi: ${title}`}
              width={1200}
              height={630}
              style={{ aspectRatio: '1200 / 630' }}
              loading="lazy"
              decoding="async"
            />

            <div className="modal__actions">
              <button
                type="button"
                className="sharebtn"
                onClick={() => void share()}
                disabled={busy}
              >
                {busy ? 'Menyedia…' : 'Kongsi'}
              </button>
              <button type="button" className="sharebtn" onClick={download}>
                Muat turun
              </button>
              <button type="button" className="sharebtn" onClick={() => void copyLink()}>
                Salin pautan
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}
    </>
  );
}
