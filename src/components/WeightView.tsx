import { useState } from 'preact/hooks';
import type { Data } from '../lib/db.ts';
import { deleteWeight, saveWeight } from '../lib/db.ts';
import type { Unit, WeightEntry } from '../lib/types.ts';
import { checkWeight, convert, dayKeyOf, dayTime, movingAverage, weightSummary } from '../lib/weight.ts';
import { Confirm } from './Confirm.tsx';
import { type ChartPoint, LineChart } from './LineChart.tsx';
import { NumInput } from './NumInput.tsx';

const num = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const shortDate = (t: number) => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
const longDate = (key: string) =>
  new Date(dayTime(key)).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

interface Props {
  data: Data;
  reload: () => Promise<unknown>;
}

/** "Weight today": one field, always at the top of History. */
export function WeightLog({ data, reload }: Props) {
  const unit = data.settings.unit;
  const today = dayKeyOf(new Date());
  const existing = data.weights.find((w) => w.date === today);
  const [value, setValue] = useState<number | null>(existing ? convert(existing.weight, existing.unit, unit) : null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const save = async () => {
    const problem = checkWeight(value, unit);
    if (problem || value == null) {
      setError(problem ?? '');
      return;
    }
    setError('');
    await saveWeight({ date: today, weight: value, unit });
    await reload();
    setSaved(`Saved ${num.format(value)} ${unit} for today.`);
  };

  return (
    <article class="card weight-log">
      <div class="weight-row">
        <label class="grow">
          <span class="muted">Weight today ({unit})</span>
          <NumInput value={value} label={`Weight today in ${unit}`} placeholder={unit === 'kg' ? 'e.g. 78.4' : 'e.g. 172.8'} onCommit={setValue} />
        </label>
        <button type="button" class="btn" onClick={save}>
          {existing ? 'Update' : 'Save'}
        </button>
      </div>
      {existing && !saved && (
        <p class="muted">
          Logged today: {num.format(convert(existing.weight, existing.unit, unit))} {unit}
        </p>
      )}
      {error && (
        <p class="errors" role="alert">
          <strong>!</strong> {error}
        </p>
      )}
      {saved && (
        <p class="muted" role="status">
          ✓ {saved}
        </p>
      )}
    </article>
  );
}

/** Body weight chart (readings + 7-day average), summary, and the editable list of readings. */
export function WeightHistory({ data, reload }: Props) {
  const unit = data.settings.unit;
  const [selected, setSelected] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const series = movingAverage(data.weights, unit);
  const summary = weightSummary(data.weights, unit);

  if (series.length === 0) {
    return (
      <section class="empty small">
        <h2>No weight logged yet</h2>
        <p>Log your weight above. A chart appears here, with a 7-day average that evens out day-to-day swings.</p>
      </section>
    );
  }

  const points: ChartPoint[] = series.map((p) => ({ id: p.date, t: dayTime(p.date), y: p.weight, marked: false }));
  const trend = series.map((p) => ({ t: dayTime(p.date), y: p.average }));
  const sel = series.find((p) => p.date === selected) ?? series.at(-1);
  const newestFirst = [...data.weights].sort((a, b) => (a.date < b.date ? 1 : -1));
  const listed = showAll ? newestFirst : newestFirst.slice(0, 14);

  return (
    <section>
      <article class="card">
        <h3>Body weight</h3>
        {summary && (
          <p class="lead">
            <span class="num">
              {num.format(summary.average)} {unit}
            </span>{' '}
            <span class="muted">
              7-day average
              {summary.change &&
                ` · change over ${summary.change.weeks} week${summary.change.weeks === 1 ? '' : 's'} ${summary.change.amount > 0 ? '+' : summary.change.amount < 0 ? '−' : '±'}${num.format(Math.abs(summary.change.amount))} ${unit}`}
            </span>
          </p>
        )}
        <LineChart
          points={points}
          trend={trend}
          connect={false}
          selectedId={sel?.date ?? null}
          onSelect={setSelected}
          formatY={(v) => num.format(v)}
          formatX={shortDate}
          label={`Body weight, ${series.length} readings, with 7-day average`}
        />
        <p class="legend muted">
          <span class="key-reading" aria-hidden="true" /> reading <span class="key-line" aria-hidden="true" /> 7-day average
        </p>
        {sel && (
          <div class="detail" aria-live="polite">
            <strong>{longDate(sel.date)}</strong>
            <p class="num">
              {num.format(sel.weight)} {unit} <span class="muted">· 7-day average {num.format(sel.average)} {unit}</span>
            </p>
          </div>
        )}
      </article>

      <article class="card">
        <h3>Readings</h3>
        <ul class="weight-list">
          {listed.map((w) => (
            <WeightRow key={w.date} entry={w} unit={unit} reload={reload} />
          ))}
        </ul>
        {newestFirst.length > listed.length && (
          <button type="button" class="link" onClick={() => setShowAll(true)}>
            Show all {newestFirst.length} readings
          </button>
        )}
      </article>
    </section>
  );
}

function WeightRow({ entry, unit, reload }: { entry: WeightEntry; unit: Unit; reload: () => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  const shown = convert(entry.weight, entry.unit, unit);
  const [value, setValue] = useState<number | null>(shown);
  const [error, setError] = useState('');

  if (editing) {
    return (
      <li class="weight-item editing-row">
        <span>{longDate(entry.date)}</span>
        <div class="row">
          <NumInput value={value} label={`Weight on ${longDate(entry.date)}`} onCommit={setValue} />
          <button
            type="button"
            class="btn"
            onClick={async () => {
              const problem = checkWeight(value, unit);
              if (problem || value == null) {
                setError(problem ?? '');
                return;
              }
              await saveWeight({ date: entry.date, weight: value, unit });
              setEditing(false);
              await reload();
            }}
          >
            Save
          </button>
          <button type="button" class="btn ghost" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
        {error && <p class="errors">{error}</p>}
      </li>
    );
  }

  return (
    <li class="weight-item">
      <span>{longDate(entry.date)}</span>
      <span class="num">
        {num.format(shown)} {unit}
      </span>
      <div class="row tight">
        <button type="button" class="btn ghost small" onClick={() => setEditing(true)}>
          Edit
        </button>
        <Confirm
          label="Delete"
          question={`Delete the reading for ${longDate(entry.date)}?`}
          confirmLabel="Delete"
          onConfirm={async () => {
            await deleteWeight(entry.date);
            await reload();
          }}
        />
      </div>
    </li>
  );
}
