/**
 * Panel turnamen MLBB (PandaScore).
 *
 * Keadaan ralat dikendalikan dengan jujur: tanpa token PandaScore, panel
 * memberitahu apa yang tidak dapat diperoleh - bukan senarai kosong.
 */
import { useAlmanac } from '../data/AlmanacContext';
import { formatDateTime } from '../lib/format';
import { EmptyState, ErrorState, Panel, SafeImg } from './ui';

function statusBadgeClass(status: string | null): string {
  const key = (status ?? '').toLowerCase();
  if (key === 'running' || key === 'live') return 'tourrow__badge tourrow__badge--live';
  if (key === 'not_started' || key === 'upcoming') return 'tourrow__badge tourrow__badge--upcoming';
  return 'tourrow__badge';
}

function statusLabel(status: string | null): string | null {
  const key = (status ?? '').toLowerCase();
  if (key === 'running' || key === 'live') return 'LIVE';
  if (key === 'not_started' || key === 'upcoming') return 'AKAN DATANG';
  if (key === 'finished' || key === 'ended') return 'SELESAI';
  return null;
}

export function TournamentPanel() {
  const { tournaments, tournamentsStatus } = useAlmanac();

  if (tournamentsStatus === 'loading') {
    return (
      <Panel title="Turnamen seterusnya">
        <div className="tourlist" aria-hidden="true">
          {Array.from({ length: 3 }, (_, index) => (
            <div className="skel skel--tourrow" key={index} />
          ))}
        </div>
        <p className="sr-only" role="status">
          Memuat jadual turnamen…
        </p>
      </Panel>
    );
  }

  if (tournamentsStatus === 'error' || !tournaments) {
    return (
      <Panel title="Turnamen seterusnya">
        <ErrorState
          title="Data unavailable"
          detail={
            tournaments?.reason === 'no_token'
              ? 'Token PandaScore belum ditetapkan pada Worker, jadi senarai turnamen belum boleh ditarik.'
              : (tournaments?.message ?? 'Senarai turnamen tidak dapat dimuatkan sekarang.')
          }
          source={tournaments?.source}
          sourceUrl={tournaments?.source_url}
          lastUpdated={tournaments?.fetched_at ? formatDateTime(tournaments.fetched_at) : null}
        />
      </Panel>
    );
  }

  if (tournaments.tournaments.length === 0) {
    return (
      <Panel title="Turnamen seterusnya">
        <EmptyState
          title="Tiada turnamen"
          detail={
            tournaments.message ??
            'PandaScore tidak menyenaraikan turnamen MLBB yang akan datang.'
          }
        />
      </Panel>
    );
  }

  const isRecent = tournaments.scope === 'recent';

  return (
    <Panel
      title={isRecent ? 'Turnamen terkini' : 'Turnamen seterusnya'}
      hint={`${tournaments.count} dari ${tournaments.source}`}
    >
      {isRecent && tournaments.message ? (
        <p className="panel__note">{tournaments.message}</p>
      ) : null}
      <ul className="tourlist">
        {tournaments.tournaments.slice(0, 6).map((tournament) => {
          const badge = statusLabel(tournament.status);
          const safeUrl =
            tournament.url && /^https?:\/\//i.test(tournament.url) ? tournament.url : null;
          return (
            <li className="tourrow" key={tournament.id}>
              <SafeImg
                src={tournament.league_image}
                width={34}
                height={34}
                className="tourrow__logo"
                fallbackText={(tournament.league || tournament.name || 'T').slice(0, 2).toUpperCase()}
              />
              <div className="tourrow__main">
                <div className="tourrow__titleline">
                  {safeUrl ? (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="tourrow__name"
                    >
                      {tournament.name}
                    </a>
                  ) : (
                    <span className="tourrow__name">{tournament.name}</span>
                  )}
                  {badge ? <span className={statusBadgeClass(tournament.status)}>{badge}</span> : null}
                </div>
                <span className="tourrow__meta">
                  {tournament.league ? `${tournament.league} · ` : ''}
                  {tournament.begin_at ? formatDateTime(tournament.begin_at) : 'tarikh belum diumum'}
                  {tournament.number_of_teams ? ` · ${tournament.number_of_teams} pasukan` : ''}
                </span>
              </div>
              {tournament.prizepool || tournament.winner_name ? (
                <div className="tourrow__aside">
                  {tournament.prizepool ? (
                    <span className="tourrow__prize">{tournament.prizepool}</span>
                  ) : null}
                  {tournament.winner_name ? (
                    <span className="tourrow__winner">Juara: {tournament.winner_name}</span>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
