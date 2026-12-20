import { useEffect, useRef, useState } from 'preact/hooks';
import { niceTicks } from '../lib/history.ts';

export interface ChartPoint {
  id: string;
  /** Time in ms. */
  t: number;
  y: number;
  /** Drawn as a diamond: the weight went up in this session. */
  marked: boolean;
}

interface Props {
  points: ChartPoint[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  formatY: (v: number) => string;
  formatX: (t: number) => string;
  label: string;
  /** false: points only, no line through them (e.g. daily weigh-ins). Default true. */
  connect?: boolean;
  /** A second, smoothed line drawn over the points (e.g. a 7-day average). */
  trend?: { t: number; y: number }[];
  /** A shaded range, e.g. 90–110% of plan. */
  band?: { lo: number; hi: number; label: string };
  /** A dashed horizontal line, e.g. the average. */
  refLine?: { y: number; label: string };
  /** Break the line where two points are further apart than this (ms): missing days show as gaps. */
  breakAfter?: number;
}

const H = 240;
const PAD = { l: 52, r: 18, t: 16, b: 32 };

/** Single-series line chart drawn as SVG at its real pixel width. Tap, hover or focus a point to select it. */
export function LineChart({ points, selectedId, onSelect, formatY, formatX, label, connect = true, trend, band, refLine, breakAfter }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 320;
      setW(Math.max(240, Math.round(width)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (points.length === 0) return null;

  const ys = [...points.map((p) => p.y), ...(trend ?? []).map((p) => p.y), ...(band ? [band.lo, band.hi] : []), ...(refLine ? [refLine.y] : [])];
  const ticks = niceTicks(Math.min(...ys), Math.max(...ys), 4);
  const yLo = ticks[0];
  const yHi = ticks.at(-1) ?? yLo + 1;
  const t0 = points[0].t;
  const t1 = points.at(-1)?.t ?? t0;
  const iw = w - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const X = (t: number) => (t1 === t0 ? PAD.l + iw / 2 : PAD.l + ((t - t0) / (t1 - t0)) * iw);
  const Y = (v: number) => PAD.t + ih - ((v - yLo) / (yHi - yLo || 1)) * ih;
  const toPath = (list: { t: number; y: number }[], gap = Infinity) =>
    list.map((p, i) => `${i && p.t - list[i - 1].t <= gap ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('');
  const path = connect ? toPath(points, breakAfter) : '';
  const trendPath = trend && trend.length > 1 ? toPath(trend) : '';
  const sel = points.find((p) => p.id === selectedId);

  // Date labels: first and last, plus the middle when there is room.
  const xLabels: number[] = t1 === t0 ? [t0] : w >= 420 ? [t0, (t0 + t1) / 2, t1] : [t0, t1];

  return (
    <div class="chart" ref={ref}>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={label}>
        <g class="grid">
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={w - PAD.r} y1={Y(v)} y2={Y(v)} />
              <text x={PAD.l - 8} y={Y(v) + 4} text-anchor="end">
                {formatY(v)}
              </text>
            </g>
          ))}
        </g>
        <g class="x-labels">
          {xLabels.map((t, i) => (
            <text
              key={t}
              x={X(t)}
              y={H - 10}
              text-anchor={xLabels.length === 1 ? 'middle' : i === 0 ? 'start' : i === xLabels.length - 1 ? 'end' : 'middle'}
            >
              {formatX(t)}
            </text>
          ))}
        </g>
        {band && (
          <g class="band">
            <rect x={PAD.l} width={iw} y={Y(band.hi)} height={Math.max(0, Y(band.lo) - Y(band.hi))} />
            <text x={w - PAD.r - 4} y={Y(band.hi) + 13} text-anchor="end">
              {band.label}
            </text>
          </g>
        )}
        {refLine && (
          <g class="ref">
            <line x1={PAD.l} x2={w - PAD.r} y1={Y(refLine.y)} y2={Y(refLine.y)} />
            <text x={PAD.l + 4} y={Y(refLine.y) - 5}>
              {refLine.label}
            </text>
          </g>
        )}
        {sel && <line class="crosshair" x1={X(sel.t)} x2={X(sel.t)} y1={PAD.t} y2={PAD.t + ih} />}
        {path && <path class="series" d={path} />}
        {trendPath && <path class="series trend" d={trendPath} />}
        {points.map((p) => {
          const cx = X(p.t);
          const cy = Y(p.y);
          const on = p.id === selectedId;
          const r = on ? 6.5 : 5;
          return (
            <g key={p.id}>
              {p.marked ? (
                <path class={`mark diamond${on ? ' on' : ''}`} d={`M${cx} ${cy - r - 1.5}L${cx + r + 1.5} ${cy}L${cx} ${cy + r + 1.5}L${cx - r - 1.5} ${cy}Z`} />
              ) : (
                <circle class={`mark${connect ? '' : ' loose'}${on ? ' on' : ''}`} cx={cx} cy={cy} r={connect ? r : r - 1} />
              )}
              <circle
                class="hit"
                cx={cx}
                cy={cy}
                r={18}
                tabIndex={0}
                role="button"
                aria-label={`${formatX(p.t)}: ${formatY(p.y)}`}
                onClick={() => onSelect(p.id)}
                onMouseEnter={() => onSelect(p.id)}
                onFocus={() => onSelect(p.id)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
