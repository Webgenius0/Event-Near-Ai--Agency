import { cn } from '@/lib/utils';

export interface BarDatum {
  /** Accessible label, e.g. "Week of Nov 10". */
  label: string;
  value: number;
  /** Highlighted bar (G-06: the current week in rose-500, earlier weeks rose-100). */
  highlight?: boolean;
}

/**
 * Simple column chart (G-06 "Bookings per week"): bars on three light grid lines, no axis text — the values are
 * in a visually hidden list for screen readers.
 */
export function BarChart({ data, label, height = 120, format = String }: { data: BarDatum[]; label: string; height?: number; format?: (value: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const width = data.length * 48;
  const barWidth = 24;
  return (
    <figure className="flex flex-col">
      <svg role="img" aria-label={label} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="h-36 w-full">
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1={0} x2={width} y1={height * f} y2={height * f} className="stroke-neutral-200" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {data.map((d, i) => {
          const h = Math.max(2, (d.value / max) * (height - 8));
          return (
            <rect
              key={d.label}
              x={i * 48 + (48 - barWidth) / 2}
              y={height - h}
              width={barWidth}
              height={h}
              rx={3}
              className={cn(d.highlight ? 'fill-rose-500' : 'fill-rose-100')}
            />
          );
        })}
      </svg>
      <figcaption className="sr-only">
        <ul>
          {data.map((d) => (
            <li key={d.label}>
              {d.label}: {format(d.value)}
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}

export interface DonutDatum {
  key: string;
  label: string;
  value: number;
  /** Tailwind stroke + bg classes from the status tokens, e.g. `stroke-status-info-fg` / `bg-status-info-fg`. */
  strokeClass: string;
  dotClass: string;
}

/** Ring chart with a legend "Confirmed · 34%" (G-06 "Bookings by status"). Empty data → a grey ring. */
export function DonutChart({ data, label, emptyLabel }: { data: DonutDatum[]; label: string; emptyLabel: string }) {
  const total = data.reduce((n, d) => n + d.value, 0);
  const r = 40;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const shown = data.filter((d) => d.value > 0);
  const pct = (v: number) => (total === 0 ? 0 : Math.round((v / total) * 100));
  return (
    <figure className="flex flex-wrap items-center gap-xl">
      <svg role="img" aria-label={label} viewBox="0 0 120 120" className="h-36 w-36 shrink-0 -rotate-90">
        <circle cx={60} cy={60} r={r} fill="none" strokeWidth={20} className="stroke-neutral-100" />
        {shown.map((d) => {
          const len = (d.value / total) * c;
          const el = <circle key={d.key} cx={60} cy={60} r={r} fill="none" strokeWidth={20} strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset} className={d.strokeClass} />;
          offset += len;
          return el;
        })}
      </svg>
      <figcaption>
        {total === 0 ? (
          <p className="text-body-s-13 text-secondary">{emptyLabel}</p>
        ) : (
          <ul className="flex flex-col gap-xs">
            {shown.map((d) => (
              <li key={d.key} className="flex items-center gap-sm text-body-s-13 text-secondary">
                <span aria-hidden className={cn('h-2.5 w-2.5 shrink-0 rounded-full', d.dotClass)} />
                <span>
                  {d.label} · {pct(d.value)}%
                </span>
              </li>
            ))}
          </ul>
        )}
      </figcaption>
    </figure>
  );
}

export interface LinePoint {
  /** Accessible label, e.g. "Week of Nov 10" */
  label: string;
  value: number;
}

/**
 * Line chart with data points (G-30 "Bookings for this service — Last 7 weeks").
 */
export function LineChart({
  data,
  label,
  height = 140,
}: {
  data: LinePoint[];
  label: string;
  height?: number;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const min = Math.min(...data.map((d) => d.value));
  const range = max - min || 1;
  const paddingX = 24;
  const paddingY = 20;
  const chartWidth = 500;
  const chartHeight = height;
  const innerWidth = chartWidth - paddingX * 2;
  const innerHeight = chartHeight - paddingY * 2;

  const points = data.map((d, i) => {
    const x = paddingX + (i / Math.max(1, data.length - 1)) * innerWidth;
    const y = paddingY + innerHeight - ((d.value - min) / range) * innerHeight;
    return { x, y, ...d };
  });

  const pathD = points.reduce((acc, p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`), '');

  return (
    <figure className="flex flex-col">
      <svg role="img" aria-label={label} viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="h-40 w-full overflow-visible">
        {[0.25, 0.5, 0.75].map((f) => (
          <line
            key={f}
            x1={0}
            x2={chartWidth}
            y1={chartHeight * f}
            y2={chartHeight * f}
            className="stroke-neutral-200"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {points.length > 1 && (
          <path d={pathD} fill="none" className="stroke-action-primary stroke-[2.5]" strokeLinecap="round" strokeLinejoin="round" />
        )}
        {points.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={4.5}
            className="fill-card stroke-action-primary stroke-[2.5]"
          />
        ))}
      </svg>
      <figcaption className="sr-only">
        <ul>
          {data.map((d) => (
            <li key={d.label}>
              {d.label}: {d.value}
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
