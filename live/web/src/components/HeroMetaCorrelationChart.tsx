/**
 * Carta korelasi patch-meta.
 *
 * Memplot tiga rate (win / pick / ban) satu hero merentas masa, dengan
 * peristiwa patch dilukis sebagai garis menegak berwarna.
 * Palet diselaraskan kepada docs/brand/board.html.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import {
  PATCH_CHANGE_LABEL,
  PATCH_MARKER_COLOR,
  groupPatchHistoryByDate,
  truncateSummary,
  type LiveTrendPoint,
  type PatchChangeType,
  type PatchHistoryEntry,
} from '../lib/heroTrend';

export interface HeroMetaCorrelationChartProps {
  /** Siri tren live. Rate yang tiada mesti null - bukan 0. */
  liveTrendData: readonly LiveTrendPoint[];
  /** Peristiwa patch untuk dilukis sebagai marker. */
  patchHistory: readonly PatchHistoryEntry[];
  /** Nama hero - tajuk carta. */
  heroName?: string;
  /** URL portrait - dimuat lazy dengan width/height supaya tiada CLS. */
  portraitUrl?: string | null;
  /** Tinggi carta dalam px (mobile lebih pendek). */
  height?: number;
}

type SeriesKey = 'winRate' | 'pickRate' | 'banRate';

interface SeriesDefinition {
  key: SeriesKey;
  label: string;
  color: string;
}

const SERIES: readonly SeriesDefinition[] = [
  { key: 'winRate', label: 'Win rate', color: '#00E5FF' },
  { key: 'pickRate', label: 'Pick rate', color: '#F5C518' },
  { key: 'banRate', label: 'Ban rate', color: '#8A97B0' },
];

function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const query = window.matchMedia('(max-width: 719px)');
    setIsMobile(query.matches);

    const update = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return isMobile;
}

function compactDate(value: string): string {
  return value.length >= 10 ? value.slice(5) : value;
}

interface TooltipPayloadItem {
  dataKey?: string | number;
  value?: number | string | null;
  color?: string;
  name?: string;
}

interface ChartTooltipProps {
  active?: boolean | undefined;
  label?: string | number | undefined;
  payload?: TooltipPayloadItem[] | undefined;
  patchEvents?: PatchHistoryEntry[] | undefined;
}

function ChartTooltip({ active, label, payload, patchEvents }: ChartTooltipProps) {
  if (!active) return null;

  const date = String(label ?? '');
  const rows = (payload ?? []).filter(
    (item) => typeof item.value === 'number' && Number.isFinite(item.value)
  );
  const events = patchEvents ?? [];

  return (
    <div className="rounded-md border border-line-soft bg-surface2 p-2.5 text-xs text-ink">
      <div className="mb-1.5 font-mono text-[11px] text-muted">{date}</div>

      {rows.length > 0 ? (
        <ul className="m-0 list-none p-0">
          {rows.map((row) => {
            const definition = SERIES.find((series) => series.key === row.dataKey);
            return (
              <li key={String(row.dataKey)} className="flex items-center gap-2 py-0.5">
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 rounded-xs"
                  style={{ background: row.color ?? definition?.color ?? '#8A97B0' }}
                />
                <span className="text-muted">{definition?.label ?? String(row.dataKey)}</span>
                <span className="ml-auto font-mono font-bold tabular-nums text-ink">
                  {Number(row.value).toFixed(2)}%
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0 text-muted">Tiada rate pada tarikh ini.</p>
      )}

      {events.length > 0 ? (
        <div className="mt-2 border-t border-line pt-2">
          {events.map((event) => (
            <div key={`${event.patchVersion}-${event.changeType}`} className="py-1">
              <div className="flex items-center gap-2">
                <span
                  className="rounded-xs px-1.5 py-0.5 font-mono text-[10px] font-bold"
                  style={{
                    background: `${PATCH_MARKER_COLOR[event.changeType]}1E`,
                    color: PATCH_MARKER_COLOR[event.changeType],
                  }}
                >
                  {PATCH_CHANGE_LABEL[event.changeType]}
                </span>
                <span className="font-mono text-[11px] text-archive">{event.patchVersion}</span>
              </div>
              {event.summary ? (
                <p className="mb-0 mt-1 max-w-64 text-[11px] text-muted">
                  {truncateSummary(event.summary)}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

interface PatchTickProps {
  version: string;
  color: string;
  showText: boolean;
}

function PatchTick({ version, color, showText }: PatchTickProps) {
  if (!showText) return <g />;
  return (
    <g>
      <text
        x={0}
        y={-6}
        textAnchor="middle"
        fill={color}
        fontSize={10}
        fontFamily="JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
      >
        {version}
      </text>
    </g>
  );
}

export function HeroMetaCorrelationChart({
  liveTrendData,
  patchHistory,
  heroName,
  portraitUrl,
  height = 320,
}: HeroMetaCorrelationChartProps) {
  const isMobile = useIsMobile();
  const [hidden, setHidden] = useState<Record<SeriesKey, boolean>>({
    winRate: false,
    pickRate: false,
    banRate: false,
  });

  const points = useMemo(() => [...liveTrendData], [liveTrendData]);
  const events = useMemo(() => [...patchHistory], [patchHistory]);

  const pointDates = useMemo(() => new Set(points.map((point) => point.date)), [points]);
  const visibleEvents = useMemo(
    () => events.filter((event) => pointDates.has(event.date)),
    [events, pointDates]
  );
  const outsideRangeCount = events.length - visibleEvents.length;

  const eventsByDate = useMemo(
    () => groupPatchHistoryByDate(visibleEvents),
    [visibleEvents]
  );

  const visibleSeries = SERIES.filter((series) => !hidden[series.key]);
  const tickStep = Math.max(1, Math.ceil(points.length / (isMobile ? 4 : 8)));
  const showPatchLabels = visibleEvents.length > 0 && visibleEvents.length <= (isMobile ? 4 : 8);

  const toggle = (key: SeriesKey) => {
    setHidden((previous) => ({ ...previous, [key]: !previous[key] }));
  };

  if (points.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-line-soft bg-surface p-6 text-center text-sm text-muted">
        Belum ada siri live untuk carta ini. Snapshot harian akan mengisi trend
        selepas beberapa hari.
      </div>
    );
  }

  return (
    <div className="rounded-md border border-line bg-surface p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center gap-3 border-b border-line pb-2.5">
        {portraitUrl ? (
          <img
            src={portraitUrl}
            alt=""
            width={40}
            height={40}
            style={{ aspectRatio: '1 / 1' }}
            loading="lazy"
            decoding="async"
            className="h-10 w-10 shrink-0 rounded-sm border border-line-soft bg-surface2 object-cover"
            onError={(event) => {
              event.currentTarget.style.visibility = 'hidden';
            }}
          />
        ) : null}
        <div className="min-w-0">
          <h3 className="m-0 text-sm font-bold text-ink">
            {heroName ? `${heroName} · patch vs meta` : 'Patch vs meta'}
          </h3>
          <p className="m-0 font-mono text-[11px] text-muted">
            {points.length} titik · {visibleEvents.length} peristiwa patch
            {outsideRangeCount > 0
              ? ` · ${outsideRangeCount} patch lama di luar julat carta`
              : ''}
          </p>
        </div>
      </div>

      {/* Kawalan siri */}
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Siri carta">
        {SERIES.map((series) => {
          const isOn = !hidden[series.key];
          return (
            <button
              key={series.key}
              type="button"
              aria-pressed={isOn}
              onClick={() => toggle(series.key)}
              className="flex min-h-8 cursor-pointer items-center gap-2 rounded-sm border px-2.5 py-1 text-xs font-semibold"
              style={{
                borderColor: isOn ? series.color : '#222C42',
                color: isOn ? series.color : '#8A97B0',
                background: isOn ? `${series.color}14` : '#0E1422',
              }}
            >
              <span
                aria-hidden="true"
                className="inline-block h-2 w-2 rounded-xs"
                style={{ background: isOn ? series.color : '#2F3C57' }}
              />
              {series.label}
            </button>
          );
        })}
      </div>

      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height={height}>
          <LineChart data={points} margin={{ top: 18, right: 12, bottom: 4, left: -12 }}>
            <CartesianGrid stroke="#1A2236" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="date"
              tick={{ fill: '#8A97B0', fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: '#222C42' }}
              interval={tickStep - 1}
              tickFormatter={(value: string) => (isMobile ? compactDate(value) : value)}
              minTickGap={8}
              padding={{ left: 6, right: 34 }}
            />
            <YAxis
              tick={{ fill: '#8A97B0', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={52}
              domain={['auto', 'auto']}
              tickFormatter={(value: number) => `${value.toFixed(0)}%`}
            />
            <Tooltip
              cursor={{ stroke: '#2F3C57' }}
              content={(props) => (
                <ChartTooltip
                  active={props.active}
                  label={props.label}
                  payload={props.payload as unknown as TooltipPayloadItem[] | undefined}
                  patchEvents={eventsByDate.get(String(props.label ?? '')) ?? []}
                />
              )}
            />

            {visibleEvents.map((event) => (
              <ReferenceLine
                key={`${event.patchVersion}-${event.date}-${event.changeType}`}
                x={event.date}
                stroke={PATCH_MARKER_COLOR[event.changeType]}
                strokeWidth={1.5}
                strokeDasharray="4 4"
                label={
                  <PatchTick
                    version={event.patchVersion}
                    color={PATCH_MARKER_COLOR[event.changeType]}
                    showText={showPatchLabels}
                  />
                }
              />
            ))}

            {visibleSeries.map((series) => (
              <Line
                key={series.key}
                type="monotone"
                dataKey={series.key}
                name={series.label}
                stroke={series.color}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {visibleEvents.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-2.5 text-[11px] text-muted">
          {(['buff', 'nerf', 'adjustment'] as PatchChangeType[]).map((type) => (
            <span key={type} className="flex items-center gap-1.5 font-mono">
              <span
                aria-hidden="true"
                className="inline-block h-0.5 w-5"
                style={{ background: PATCH_MARKER_COLOR[type] }}
              />
              {PATCH_CHANGE_LABEL[type]}
            </span>
          ))}
          <span className="ml-auto text-muted">
            {showPatchLabels ? 'Versi patch ditulis pada paksi' : 'Ketuk carta untuk versi patch'}
          </span>
        </div>
      ) : null}
    </div>
  );
}
