import { useState } from 'preact/hooks';
import { type ChartPoint, LineChart } from '../components/LineChart.tsx';
import type { Data } from '../lib/db.ts';
import { exerciseList, exerciseSeries, type Measure, measureMeta, measuresFor, valueOf } from '../lib/history.ts';
import { setLabel } from '../lib/kind.ts';

const num = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const shortDate = (t: number | string) => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
const longDate = (t: string) => new Date(t).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export function Progress({ data }: { data: Data }) {
  const exercises = exerciseList(data.sessions, data.plan);
  const [exId, setExId] = useState('');
  const [measure, setMeasure] = useState<Measure>('top');
  const [selected, setSelected] = useState<string | null>(null);

  if (exercises.length === 0) {
    return (
      <section class="empty small">
        <h2>No progress to show yet</h2>
        <p>Finish a workout and your charts appear here.</p>
      </section>
    );
  }

  const current = exercises.find((x) => x.id === exId) ?? exercises[0];
  const series = exerciseSeries(current, data.sessions);
  const allExercises = [data.plan, ...data.plans].flatMap((p) => p?.workouts ?? []).flatMap((w) => w.exercises);
  const kind = allExercises.find((x) => x.id === current.id)?.kind;
  const available = measuresFor(series, kind);
  const m = available.includes(measure) ? measure : available[0];
  const meta = measureMeta(m, kind);
  // Sessions remember their unit; older ones fall back to the current setting.
  const unitOf = (p?: { unit?: string }) => p?.unit ?? data.settings.unit;
  const unit = meta.hasUnit ? ` ${unitOf(series.at(-1))}` : '';
  const sel = series.find((p) => p.sessionId === selected) ?? series.at(-1);
  const first = series[0];
  const last = series.at(-1) ?? first;
  const ups = series.filter((p) => p.increased).length;

  const points: ChartPoint[] = series.map((p) => ({
    id: p.sessionId,
    t: new Date(p.date).getTime(),
    y: valueOf(p, m),
    marked: p.increased,
  }));

  return (
    <section>
      <div class="row">
        <select
          aria-label="Exercise"
          class="grow"
          value={current.id}
          onChange={(e) => {
            setExId(e.currentTarget.value);
            setSelected(null);
          }}
        >
          {exercises.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </div>

      {available.length > 1 && (
        <div class="seg" role="group" aria-label="Measure">
          {available.map((id) => (
            <button type="button" key={id} aria-pressed={id === m} class={id === m ? 'on' : ''} onClick={() => setMeasure(id)}>
              {measureMeta(id, kind).short}
            </button>
          ))}
        </div>
      )}

      <article class="card">
        <h3>{meta.label}</h3>
        {series.length > 1 ? (
          <p class="lead">
            <span class="num">
              {num.format(valueOf(first, m))} → {num.format(valueOf(last, m))}
              {unit}
            </span>{' '}
            <span class="muted">
              over {series.length} sessions since {shortDate(first.date)}
              {ups > 0 && ` · weight went up ${ups} time${ups === 1 ? '' : 's'}`}
            </span>
          </p>
        ) : (
          <p class="muted">One session so far. Log more to see a trend.</p>
        )}

        <LineChart
          points={points}
          selectedId={sel?.sessionId ?? null}
          onSelect={setSelected}
          formatY={(v) => num.format(v)}
          formatX={shortDate}
          label={`${meta.label} for ${current.name}, ${series.length} sessions`}
        />
        <p class="legend muted">
          <span class="key-dot" aria-hidden="true" /> session <span class="key-diamond" aria-hidden="true" /> weight went up
        </p>

        {sel && (
          <div class="detail" aria-live="polite">
            <div class="detail-head">
              <strong>{longDate(sel.date)}</strong>
              {sel.increased && <span class="badge">↑ weight up</span>}
            </div>
            <p class="muted">{sel.workoutName}</p>
            <p class="num">
              {sel.sets.map((x) => setLabel(x, kind ?? 'weight', unitOf(sel))).join('  ·  ')}
              {(kind ?? 'weight') === 'weight' && <span class="muted"> {unitOf(sel)}</span>}
            </p>
            <p class="muted">
              {meta.short}: {num.format(valueOf(sel, m))}
              {unit}
            </p>
          </div>
        )}

        <details>
          <summary>Show as table</summary>
          <div class="scroll">
            <table class="plan-table">
              <thead>
                <tr>
                  <th>Date</th>
                  {available.map((id) => (
                    <th key={id} class="r">
                      {measureMeta(id, kind).short}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...series].reverse().map((p) => (
                  <tr key={p.sessionId}>
                    <td class="nowrap">
                      {shortDate(p.date)} {p.increased && <span aria-label="weight went up">↑</span>}
                    </td>
                    {available.map((id) => (
                      <td key={id} class="r num">
                        {num.format(valueOf(p, id))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </article>
    </section>
  );
}
