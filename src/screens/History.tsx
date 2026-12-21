import { useState } from 'preact/hooks';
import { Confirm } from '../components/Confirm.tsx';
import { NumInput } from '../components/NumInput.tsx';
import { WeightHistory, WeightLog } from '../components/WeightView.tsx';
import type { Data } from '../lib/db.ts';
import { deleteSession, saveSession } from '../lib/db.ts';
import { toDateInput, withDateInput } from '../lib/history.ts';
import { isCompleted } from '../lib/progression.ts';
import { addSet } from '../lib/session.ts';
import type { Session, SetLog } from '../lib/types.ts';
import { repsHeader, setLabel, weightHeader } from '../lib/kind.ts';
import type { ExerciseKind } from '../lib/types.ts';
import { Progress } from './Progress.tsx';
import { MacroBars } from '../components/MacroBars.tsx';
import { BAND, dailyMatch, dayTotals, MACRO_LABELS, type MatchMeasure, matchMeasures, matchSummary } from '../lib/mealDay.ts';
import { dayKeyOf, dayTime } from '../lib/weight.ts';
import { LineChart } from '../components/LineChart.tsx';

type View = 'progress' | 'weight' | 'food' | 'sessions';

/** All charts live here: training progress, body weight and food. Body weight is logged here too. */
export function History({ data, reload }: { data: Data; reload: () => Promise<unknown> }) {
  const [view, setView] = useState<View>('progress');
  const done = data.sessions.filter((s) => s.status === 'done');
  const tabs: { id: View; label: string }[] = [
    { id: 'progress', label: 'Progress' },
    { id: 'weight', label: 'Weight' },
    { id: 'food', label: 'Food' },
    { id: 'sessions', label: `Workouts (${done.length})` },
  ];

  return (
    <section>
      <h2 class="h">History</h2>
      <WeightLog data={data} reload={reload} />
      <div class="seg" role="group" aria-label="History view">
        {tabs.map((t) => (
          <button type="button" key={t.id} aria-pressed={view === t.id} class={view === t.id ? 'on' : ''} onClick={() => setView(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {view === 'progress' && <Progress data={data} />}
      {view === 'weight' && <WeightHistory data={data} reload={reload} />}
      {view === 'food' && <FoodToday data={data} />}
      {view === 'sessions' &&
        (done.length > 0 ? (
          <SessionList data={data} reload={reload} />
        ) : (
          <section class="empty small">
            <h2>No workouts yet</h2>
            <p>Finished workouts show up here, and you can edit them.</p>
          </section>
        ))}
    </section>
  );
}

/** Today's meals against the plan: one bar per macro, or meals eaten when the plan has no macros. */
function FoodToday({ data }: { data: Data }) {
  const plan = data.mealPlan;
  if (!plan) {
    return (
      <section class="empty small">
        <h2>No meal plan yet</h2>
        <p>Add a meal plan in the Food tab, and today's meals show here against the plan.</p>
      </section>
    );
  }
  const today = dayKeyOf(new Date());
  const totals = dayTotals(plan, data.mealLogs, today);
  return (
    <>
    <article class="card">
      <div class="card-head">
        <h3>Today</h3>
        <span class="muted nowrap">
          {totals.mealsEaten} of {totals.mealsPlanned} meals eaten
        </span>
      </div>
      <MacroBars totals={totals} />
      <p class="muted">
        {totals.macros.length === 0
          ? "This meal plan has no macros, so the chart counts meals eaten."
          : totals.plannedFrom === 'targets'
            ? `Measured against the daily targets of "${plan.name}". Only meals marked eaten count, with today's changes.`
            : `Measured against today's chosen meals in "${plan.name}". Only meals marked eaten count, with today's changes.`}
      </p>
    </article>
    <FoodOverTime data={data} today={today} />
    </>
  );
}

const DAY_MS = 86_400_000;
const shortDay = (t: number) => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
const longDay = (key: string) => new Date(dayTime(key)).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

/** How well each logged day matched the plan, one macro at a time, with the 90–110% band and the average. */
function FoodOverTime({ data, today }: { data: Data; today: string }) {
  const plan = data.mealPlan;
  const [picked, setPicked] = useState<MatchMeasure>('kcal');
  const [selected, setSelected] = useState<string | null>(null);
  if (!plan) return null;
  const measures = matchMeasures(plan, data.mealLogs, today);
  const measure = measures.includes(picked) ? picked : measures[0];
  const days = dailyMatch(plan, data.mealLogs, measure);
  const summary = matchSummary(days, today);
  const name = measure === 'meals' ? 'Meals eaten' : MACRO_LABELS[measure];
  const sel = days.find((d) => d.date === selected) ?? days.at(-1);

  return (
    <article class="card">
      <h3>Over time</h3>
      {measures.length > 1 && (
        <div class="options macro-pick" role="group" aria-label="Measure">
          {measures.map((m) => (
            <button type="button" key={m} class={`option-chip${m === measure ? ' on' : ''}`} aria-pressed={m === measure} onClick={() => setPicked(m)}>
              {m === 'meals' ? 'Meals' : MACRO_LABELS[m]}
            </button>
          ))}
        </div>
      )}
      {days.length === 0 || !summary ? (
        <p class="muted">Mark meals eaten in the Food tab, and each day's match with the plan shows here.</p>
      ) : (
        <>
          <p class="lead">
            <span class="num">{summary.average}%</span>{' '}
            <span class="muted">
              average of plan · {summary.days} day{summary.days === 1 ? '' : 's'} · {summary.inBand} within {BAND.lo}–{BAND.hi}%
            </span>
          </p>
          <LineChart
            points={days.map((d) => ({ id: d.date, t: dayTime(d.date), y: d.percent, marked: false }))}
            selectedId={sel?.date ?? null}
            onSelect={setSelected}
            formatY={(v) => `${v}%`}
            formatX={shortDay}
            breakAfter={DAY_MS * 1.5}
            band={{ lo: BAND.lo, hi: BAND.hi, label: `${BAND.lo}–${BAND.hi}%` }}
            refLine={{ y: summary.average, label: `Average ${summary.average}%` }}
            label={`${name} as a percentage of plan, ${days.length} logged days, average ${summary.average}%`}
          />
          {sel && (
            <p class="muted" role="status">
              {longDay(sel.date)}
              {sel.date === today ? ' (today, so far)' : ''}: <strong>{sel.percent}%</strong> of plan
            </p>
          )}
          <p class="muted">
            Days with nothing marked eaten are gaps, not 0%. Today isn't in the average until it's over. Days are measured against
            "{plan.name}" as it is now.
          </p>
        </>
      )}
    </article>
  );
}

function SessionList({ data, reload }: { data: Data; reload: () => Promise<unknown> }) {
  const [editing, setEditing] = useState<string | null>(null);
  const unit = data.settings.unit;
  const done = data.sessions.filter((s) => s.status === 'done').sort((a, b) => (a.date < b.date ? 1 : -1));
  // Show today's name for exercises renamed since they were logged.
  const planName = new Map(data.plans.map((p) => [p.id, p.name]));
  const currentName = new Map<string, string>();
  const kindOf = new Map<string, ExerciseKind>();
  for (const w of [...data.plans.filter((p) => p.id !== data.plan?.id), ...(data.plan ? [data.plan] : [])].flatMap((p) => p.workouts)) {
    for (const x of w.exercises) {
      currentName.set(x.id, x.name);
      kindOf.set(x.id, x.kind);
    }
  }

  return (
    <div>
      <p class="muted">Editing or deleting a workout updates your next suggested weights.</p>
      {done.map((s) =>
        editing === s.id ? (
          <SessionEditor
            key={s.id}
            session={s}
            unit={s.unit ?? unit}
            kindOf={kindOf}
            onCancel={() => setEditing(null)}
            onSave={async (updated) => {
              await saveSession(updated);
              setEditing(null);
              await reload();
            }}
          />
        ) : (
          <article class="card" key={s.id}>
            <div class="card-head">
              <h3>{s.workoutName}</h3>
              <span class="muted nowrap">
                {new Date(s.date).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}
              </span>
            </div>
            {data.plans.length > 1 && s.planId && planName.get(s.planId) && <p class="muted plan-of">{planName.get(s.planId)}</p>}
            <ul class="history-list">
              {s.entries.map((e, i) => {
                const sets = e.sets.filter(isCompleted);
                if (sets.length === 0) return null;
                const kind: ExerciseKind = (e.exerciseId && kindOf.get(e.exerciseId)) || 'weight';
                return (
                  <li key={i}>
                    <span>{(e.exerciseId && currentName.get(e.exerciseId)) || e.exercise}</span>
                    <span class="num">
                      {sets.map((x) => setLabel(x, kind, s.unit ?? unit)).join(', ')}
                      {kind === 'weight' && <span class="muted"> {s.unit ?? unit}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div class="row">
              <button type="button" class="btn ghost" onClick={() => setEditing(s.id)}>
                Edit
              </button>
              <Confirm
                label="Delete"
                question="Delete this workout? This can't be undone."
                confirmLabel="Delete workout"
                onConfirm={async () => {
                  await deleteSession(s.id);
                  await reload();
                }}
              />
            </div>
          </article>
        ),
      )}
    </div>
  );
}

interface EditorProps {
  session: Session;
  unit: string;
  kindOf: Map<string, ExerciseKind>;
  onSave: (s: Session) => void | Promise<void>;
  onCancel: () => void;
}

function SessionEditor({ session, unit, kindOf, onSave, onCancel }: EditorProps) {
  const [draft, setDraft] = useState<Session>(session);
  const [saving, setSaving] = useState(false);

  const setSet = (ei: number, si: number, patch: Partial<SetLog>) =>
    setDraft((d) => ({
      ...d,
      entries: d.entries.map((e, i) => (i !== ei ? e : { ...e, sets: e.sets.map((s, j) => (j !== si ? s : { ...s, ...patch })) })),
    }));

  const removeSet = (ei: number, si: number) =>
    setDraft((d) => ({
      ...d,
      entries: d.entries.map((e, i) => (i !== ei ? e : { ...e, sets: e.sets.filter((_, j) => j !== si) })),
    }));

  const save = async () => {
    setSaving(true);
    // A set can't be done without a rep count.
    const clean: Session = {
      ...draft,
      entries: draft.entries.map((e) => ({ ...e, sets: e.sets.map((s) => (s.reps == null ? { ...s, done: false } : s)) })),
    };
    try {
      await onSave(clean);
    } finally {
      setSaving(false);
    }
  };

  return (
    <article class="card editing">
      <div class="card-head">
        <h3>Edit {session.workoutName}</h3>
      </div>
      <label class="field">
        <span class="muted">Date</span>
        <input
          type="date"
          value={toDateInput(draft.date)}
          onInput={(e) => {
            const next = withDateInput(draft.date, e.currentTarget.value);
            if (next) setDraft((d) => ({ ...d, date: next }));
          }}
        />
      </label>

      {draft.entries.map((entry, ei) => (
        <div class="edit-entry" key={`${ei}-${entry.exercise}`}>
          <h4>{entry.exercise}</h4>
          <div class="sets">
            <div class="set-row edit head">
              <span>Set</span>
              <span>{weightHeader(kindOf.get(entry.exerciseId ?? ''), unit)}</span>
              <span>{repsHeader(kindOf.get(entry.exerciseId ?? ''))}</span>
              <span>
                <span class="sr-only">Done</span>
              </span>
              <span>
                <span class="sr-only">Remove</span>
              </span>
            </div>
            {entry.sets.map((st, si) => (
              <div class={`set-row edit${st.done ? ' done' : ''}`} key={si}>
                <span class="set-n">{si + 1}</span>
                <NumInput
                  value={st.weight}
                  label={`${entry.exercise} set ${si + 1} weight`}
                  onCommit={(v) => {
                    if (v != null) setSet(ei, si, { weight: v });
                  }}
                />
                <NumInput
                  value={st.reps}
                  integer
                  label={`${entry.exercise} set ${si + 1} reps`}
                  onCommit={(v) => setSet(ei, si, { reps: v, done: v == null ? false : st.done })}
                />
                <button
                  type="button"
                  class={`tick${st.done ? ' on' : ''}`}
                  disabled={st.reps == null}
                  aria-pressed={st.done}
                  aria-label={`${entry.exercise} set ${si + 1} done`}
                  onClick={() => setSet(ei, si, { done: !st.done })}
                >
                  ✓
                </button>
                <button
                  type="button"
                  class="remove"
                  aria-label={`Remove ${entry.exercise} set ${si + 1}`}
                  onClick={() => removeSet(ei, si)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <button type="button" class="link" onClick={() => setDraft((d) => addSet(d, ei))}>
            + Add set
          </button>
        </div>
      ))}

      <div class="row">
        <button type="button" class="btn" disabled={saving} onClick={save}>
          Save changes
        </button>
        <button type="button" class="btn ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </article>
  );
}
