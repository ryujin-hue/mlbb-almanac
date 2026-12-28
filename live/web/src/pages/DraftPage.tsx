/**
 * Draft Pick Simulator - /draft
 *
 * Draf 5v5 dengan keadaan dalam URL: boleh dikongsi, boleh di-undo,
 * dan heuristik komposisi dijalankan selepas setiap lock.
 */
import { DraftPickSimulator } from '../components/DraftPickSimulator';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ShareCard } from '../components/ShareCard';
import { currentUrl } from '../router';

export function DraftPage() {
  return (
    <div className="page">
      <header className="pagehead">
        <div className="pagehead__text">
          <h1 className="pagehead__title">Draft Pick Simulator</h1>
          <p className="pagehead__sub">
            5 pick + 5 ban setiap pasukan mengikut turutan kompetitif. Keadaan draf disimpan terus dalam URL.
          </p>
        </div>
        <div className="pagehead__actions">
          <ShareCard
            cardUrl="/draft/og"
            title="Draft Pick Simulator — MLBB Almanac"
            text="Draf 5v5: pick, ban dan amaran komposisi."
            shareUrl={currentUrl()}
          />
        </div>
      </header>

      <ErrorBoundary feature="Draft Pick Simulator">
        <DraftPickSimulator />
      </ErrorBoundary>
    </div>
  );
}
