import { useState } from 'preact/hooks';
import { Confirm } from '../components/Confirm.tsx';
import { NumInput } from '../components/NumInput.tsx';
import {
  addExercise, addWorkout, cleanNotes, type ExerciseFields, type KnownExercise, linkFreshExercises, moveExercise,
  moveWorkout, removeExercise, removeWorkout, renameExercise, renamePlan, renameWorkout, setExerciseKind, setPlanUnit,
  setSchedule, setWorkoutNotes, updateExercise, validatePlan,
} from '../lib/planEdit.ts';
import { DAYS } from '../lib/schedule.ts';
import { KINDS, rangeLabel } from '../lib/kind.ts';
import { MAX_NOTE } from '../lib/plan.ts';
import type { DayKey, Exercise, ExerciseKind, Plan, Schedule, Unit, Workout } from '../lib/types.ts';
import { fmt } from '../lib/util.ts';

interface Props {
  initial: Plan;
  isNew: boolean;
  /** Exercises from workout history (lower-cased name → id), for suggestions and history linking. */
  history: Map<string, KnownExercise>;
  /** New plans only: show "Make this my active plan", starting ticked or not. */
  activateDefault?: boolean;
  /** False while a workout is in progress: the active plan can't change then. */
  canActivate?: boolean;
  onSave: (plan: Plan, activate: boolean) => Promise<void>;
  onCancel: () => void;
}

const slotKey = (wid: string, index: number) => `${wid}:${index}`;

export function PlanEditor({ initial, isNew, history, activateDefault, canActivate = true, onSave, onCancel }: Props) {
  const [activate, setActivate] = useState(canActivate && (activateDefault ?? false));
  const [plan, setPlan] = useState<Plan>(initial);
  // Ids of exercises added in this session: they may still join an existing exercise's history by name.
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const dirty = plan !== initial;
  const unit = plan.unit;

  const suggestions = [
    ...new Set([...history.values()].map((k) => k.name).concat(plan.workouts.flatMap((w) => w.exercises.map((x) => x.name)))),
  ]
    .filter((n) => n.trim())
    .sort((a, b) => a.localeCompare(b));

  /** Close the open exercise form; a new exercise named like an existing one joins its history. */
  const closeForm = () => {
    setPlan((p) => linkFreshExercises(p, fresh, history));
    setOpen(null);
  };

  const change = (f: (p: Plan) => Plan) => {
    setPlan(f);
    setErrors([]);
  };

  const add = (wid: string) => {
    const r = addExercise(linkFreshExercises(plan, fresh, history), wid);
    const ex = r.plan.workouts.find((w) => w.id === wid)?.exercises[r.index];
    setPlan(r.plan);
    if (ex) setFresh((s) => new Set(s).add(ex.id));
    setOpen(slotKey(wid, r.index));
    setErrors([]);
  };

  const save = async () => {
    const linked = cleanNotes(linkFreshExercises(plan, fresh, history));
    const problems = validatePlan(linked);
    setPlan(linked);
    setOpen(null);
    if (problems.length > 0) {
      setErrors(problems);
      return;
    }
    setSaving(true);
    try {
      await onSave(linked, canActivate && activate);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section>
      <h2 class="h">{isNew ? 'New plan' : 'Edit plan'}</h2>
      <datalist id="exercise-names">
        {suggestions.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      <article class="card">
        <label class="field">
          <span class="muted">Plan name</span>
          <input type="text" value={plan.name} onInput={(e) => change((p) => renamePlan(p, e.currentTarget.value))} />
        </label>
        <label class="field">
          <span class="muted">Weight unit</span>
          <select value={plan.unit} onChange={(e) => change((p) => setPlanUnit(p, e.currentTarget.value as Unit))}>
            <option value="kg">kg</option>
            <option value="lb">lb</option>
          </select>
        </label>
      </article>

      {plan.workouts.map((w, wi) => (
        <WorkoutCard
          key={w.id}
          workout={w}
          first={wi === 0}
          last={wi === plan.workouts.length - 1}
          unit={unit}
          openIndex={open?.startsWith(`${w.id}:`) ? Number(open.slice(w.id.length + 1)) : null}
          fresh={fresh}
          history={history}
          plan={plan}
          onRename={(name) => change((p) => renameWorkout(p, w.id, name))}
          onNotes={(notes) => change((p) => setWorkoutNotes(p, w.id, notes))}
          onKind={(i, kind) => change((p) => setExerciseKind(p, w.id, i, kind))}
          onMove={(dir) => {
            closeForm();
            change((p) => moveWorkout(p, w.id, dir));
          }}
          onRemove={() => {
            setOpen(null);
            change((p) => removeWorkout(p, w.id));
          }}
          onOpen={(i) => {
            closeForm();
            setOpen(slotKey(w.id, i));
          }}
          onClose={closeForm}
          onAdd={() => add(w.id)}
          onMoveExercise={(i, dir) => {
            closeForm();
            change((p) => moveExercise(p, w.id, i, dir));
          }}
          onRemoveExercise={(i) => {
            setOpen(null);
            change((p) => removeExercise(p, w.id, i));
          }}
          onRenameExercise={(i, name, everywhere) => change((p) => renameExercise(p, w.id, i, name, everywhere))}
          onUpdateExercise={(i, patch) => change((p) => updateExercise(p, w.id, i, patch))}
        />
      ))}

      <button
        type="button"
        class="btn ghost wide"
        onClick={() => {
          closeForm();
          change((p) => addWorkout(p).plan);
        }}
      >
        + Add workout
      </button>

      <ScheduleEditor plan={plan} onChange={(schedule) => change((p) => setSchedule(p, schedule))} />

      {errors.length > 0 && (
        <div class="errors" role="alert">
          <p>
            <strong>! The plan can't be saved yet:</strong>
          </p>
          <ul>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <div class="finish">
        {activateDefault !== undefined && (
          <label class="check">
            <input type="checkbox" checked={activate} disabled={!canActivate} onChange={(e) => setActivate(e.currentTarget.checked)} />
            <span>
              Make this my active plan
              {!canActivate && <span class="muted"> (finish the workout in progress first)</span>}
            </span>
          </label>
        )}
        <button type="button" class="btn big" disabled={saving} onClick={save}>
          {isNew ? (activate ? 'Save and use this plan' : 'Save plan') : 'Save plan'}
        </button>
        {dirty ? (
          <Confirm label="Discard changes" question="Discard your changes to this plan?" confirmLabel="Discard" onConfirm={onCancel} />
        ) : (
          <button type="button" class="btn ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </section>
  );
}

interface WorkoutCardProps {
  workout: Workout;
  first: boolean;
  last: boolean;
  unit: Unit;
  openIndex: number | null;
  fresh: Set<string>;
  history: Map<string, KnownExercise>;
  plan: Plan;
  onRename: (name: string) => void;
  onNotes: (notes: string) => void;
  onKind: (index: number, kind: ExerciseKind) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onOpen: (index: number) => void;
  onClose: () => void;
  onAdd: () => void;
  onMoveExercise: (index: number, dir: -1 | 1) => void;
  onRemoveExercise: (index: number) => void;
  onRenameExercise: (index: number, name: string, everywhere: boolean) => void;
  onUpdateExercise: (index: number, patch: ExerciseFields) => void;
}

function WorkoutCard(props: WorkoutCardProps) {
  const { workout: w, first, last, unit, openIndex, fresh } = props;
  const label = w.name.trim() || 'this workout';
  return (
    <article class="card">
      <div class="card-head">
        <input
          class="title-in"
          type="text"
          aria-label="Workout name"
          value={w.name}
          onInput={(e) => props.onRename(e.currentTarget.value)}
        />
        <div class="icon-row">
          <button type="button" class="icon-btn" disabled={first} aria-label={`Move ${label} up`} onClick={() => props.onMove(-1)}>
            ↑
          </button>
          <button type="button" class="icon-btn" disabled={last} aria-label={`Move ${label} down`} onClick={() => props.onMove(1)}>
            ↓
          </button>
        </div>
      </div>

      <textarea
        class="notes-in"
        rows={1}
        maxLength={MAX_NOTE}
        aria-label={`Notes for ${label}`}
        placeholder="Workout notes (optional), e.g. Keep it light before the long run"
        value={w.notes ?? ''}
        onInput={(e) => props.onNotes(e.currentTarget.value)}
      />
      {w.exercises.length === 0 && <p class="muted">No exercises yet.</p>}
      <ul class="ex-list">
        {w.exercises.map((x, i) =>
          openIndex === i ? (
            <ExerciseForm
              key={`${i}-${x.id}`}
              ex={x}
              unit={unit}
              isFresh={fresh.has(x.id)}
              match={matchFor(x, props.plan, props.history, fresh)}
              onRename={(name) => props.onRenameExercise(i, name, !fresh.has(x.id))}
              onUpdate={(patch) => props.onUpdateExercise(i, patch)}
              onKind={(kind) => props.onKind(i, kind)}
              onDone={props.onClose}
              onRemove={() => props.onRemoveExercise(i)}
            />
          ) : (
            <li class="ex-row" key={`${i}-${x.id}`}>
              <button type="button" class="ex-main" onClick={() => props.onOpen(i)} aria-label={`Edit ${x.name || 'unnamed exercise'}`}>
                <strong>{x.name.trim() || 'Unnamed exercise'}</strong>
                <span class="muted">{summary(x, unit)}</span>
                {x.notes && <span class="muted note-line">{x.notes}</span>}
              </button>
              <div class="icon-row">
                <button type="button" class="icon-btn" disabled={i === 0} aria-label={`Move ${x.name || 'exercise'} up`} onClick={() => props.onMoveExercise(i, -1)}>
                  ↑
                </button>
                <button
                  type="button"
                  class="icon-btn"
                  disabled={i === w.exercises.length - 1}
                  aria-label={`Move ${x.name || 'exercise'} down`}
                  onClick={() => props.onMoveExercise(i, 1)}
                >
                  ↓
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
      <div class="row spread">
        <button type="button" class="link" onClick={props.onAdd}>
          + Add exercise
        </button>
        <Confirm label="Remove workout" question={`Remove ${label} and its exercises from the plan?`} confirmLabel="Remove" onConfirm={props.onRemove} />
      </div>
    </article>
  );
}

/** One line describing an exercise in the plan list. */
function summary(x: Exercise, unit: Unit): string {
  const base = `${x.sets} × ${rangeLabel(x)}`;
  if (x.kind === 'time') return `${base} · timed${x.start > 0 ? ` · +${fmt(x.start)} ${unit}` : ''}`;
  if (x.kind === 'bodyweight') {
    const added = x.start > 0 ? ` · start +${fmt(x.start)} ${unit}` : '';
    return `${base} · bodyweight${x.increment > 0 ? ` · +${fmt(x.increment)} ${unit} per step` : ''}${added}`;
  }
  return `${base} · ${x.increment > 0 ? `+${fmt(x.increment)} ${unit} per step` : 'no automatic increase'} · start ${fmt(x.start)} ${unit}`;
}

/** For a newly added exercise: the existing exercise its name matches, if any. */
function matchFor(x: Exercise, plan: Plan, history: Map<string, KnownExercise>, fresh: Set<string>): string | null {
  if (!fresh.has(x.id) || !x.name.trim()) return null;
  const k = x.name.trim().toLowerCase();
  for (const w of plan.workouts) for (const y of w.exercises) if (!fresh.has(y.id) && y.name.trim().toLowerCase() === k) return y.name;
  return history.get(k)?.name ?? null;
}

interface FormProps {
  ex: Exercise;
  unit: Unit;
  isFresh: boolean;
  match: string | null;
  onRename: (name: string) => void;
  onUpdate: (patch: ExerciseFields) => void;
  onKind: (kind: ExerciseKind) => void;
  onDone: () => void;
  onRemove: () => void;
}

function ExerciseForm({ ex, unit, isFresh, match, onRename, onUpdate, onKind, onDone, onRemove }: FormProps) {
  const name = ex.name.trim() || 'exercise';
  const timed = ex.kind === 'time';
  const num = (field: 'sets' | 'repMin' | 'repMax' | 'increment' | 'start', label: string, integer = false) => (
    <NumInput
      value={ex[field]}
      integer={integer}
      label={`${name}: ${label}`}
      onCommit={(v) => {
        if (v != null) onUpdate({ [field]: v });
      }}
    />
  );
  return (
    <li class="ex-form">
      <label class="field">
        <span class="muted">Exercise</span>
        <input
          type="text"
          list="exercise-names"
          autoComplete="off"
          placeholder="e.g. Goblet squat"
          value={ex.name}
          onInput={(e) => onRename(e.currentTarget.value)}
        />
      </label>
      <p class="muted hint">
        {isFresh
          ? match
            ? `Matches "${match}": its history and suggestions carry on.`
            : 'Pick a name from the suggestions to continue an exercise you already have.'
          : 'Renaming keeps this exercise’s history, in every workout it appears in.'}
      </p>
      <label class="field">
        <span class="muted">Type</span>
        <select value={ex.kind} onChange={(e) => onKind(e.currentTarget.value as ExerciseKind)}>
          {KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
      </label>
      <div class="form-grid">
        <label>
          <span class="muted">Sets</span>
          {num('sets', 'Sets', true)}
        </label>
        <label>
          <span class="muted">{timed ? 'Seconds from' : 'Reps from'}</span>
          {num('repMin', timed ? 'Seconds from' : 'Reps from', true)}
        </label>
        <label>
          <span class="muted">to</span>
          {num('repMax', timed ? 'Seconds to' : 'Reps to', true)}
        </label>
        {!timed && (
          <label>
            <span class="muted">Increase ({unit})</span>
            {num('increment', 'Increase')}
          </label>
        )}
        <label>
          <span class="muted">{ex.kind === 'weight' ? `Start (${unit})` : `Added weight (${unit})`}</span>
          {num('start', ex.kind === 'weight' ? 'Start weight' : 'Added weight')}
        </label>
      </div>
      <p class="muted hint">
        {timed
          ? 'Timed exercises never change automatically: hold longer or make it harder when you are ready.'
          : ex.kind === 'bodyweight'
            ? 'Log reps. Leave the increase at 0, or set one to add weight automatically once you reach the top of the range.'
            : 'The weight goes up by the increase when a set at the top weight reaches the top of the range.'}
      </p>
      <label class="field">
        <span class="muted">Notes (optional)</span>
        <textarea
          class="notes-in"
          rows={2}
          maxLength={MAX_NOTE}
          placeholder="e.g. 2–3 reps in reserve; skip if the calf complains"
          value={ex.notes ?? ''}
          onInput={(e) => onUpdate({ notes: e.currentTarget.value })}
        />
      </label>
      <div class="row spread">
        <button type="button" class="btn" onClick={onDone}>
          Done
        </button>
        <button type="button" class="btn ghost" onClick={onRemove}>
          Remove exercise
        </button>
      </div>
    </li>
  );
}

interface ScheduleProps {
  plan: Plan;
  onChange: (schedule: Schedule | undefined) => void;
}

/** None, a workout per weekday, or a rotation in order. */
function ScheduleEditor({ plan, onChange }: ScheduleProps) {
  const s = plan.schedule;
  const type = s?.type ?? 'none';
  const workouts = plan.workouts;
  const name = (id: string) => workouts.find((w) => w.id === id)?.name.trim() || 'Unnamed workout';

  const choose = (t: 'none' | 'weekdays' | 'rotation') => {
    if (t === 'none') onChange(undefined);
    else if (t === 'rotation') onChange({ type: 'rotation', order: workouts.map((w) => w.id) });
    else {
      // Spread workouts over Mon, Wed, Fri… as a starting point.
      const days: Partial<Record<DayKey, string>> = {};
      const slots: DayKey[] = ['mon', 'wed', 'fri', 'sat', 'tue', 'thu', 'sun'];
      workouts.slice(0, 7).forEach((w, i) => (days[slots[i]] = w.id));
      onChange({ type: 'weekdays', days });
    }
  };

  return (
    <article class="card">
      <h3>Schedule</h3>
      <div class="seg" role="group" aria-label="Schedule type">
        {(
          [
            ['none', 'None'],
            ['weekdays', 'Weekdays'],
            ['rotation', 'Rotation'],
          ] as const
        ).map(([id, label]) => (
          <button type="button" key={id} aria-pressed={type === id} class={type === id ? 'on' : ''} onClick={() => type !== id && choose(id)}>
            {label}
          </button>
        ))}
      </div>

      {type === 'none' && <p class="muted">No schedule: you pick a workout each time.</p>}

      {s?.type === 'weekdays' && (
        <>
          <p class="muted">Train shows the workout planned for today, and rest days in between.</p>
          <div class="days">
            {DAYS.map((d) => (
              <label key={d.key} class="day-row">
                <span>{d.long}</span>
                <select
                  value={s.days[d.key] ?? ''}
                  onChange={(e) => {
                    const v = e.currentTarget.value;
                    const days = { ...s.days };
                    if (v) days[d.key] = v;
                    else delete days[d.key];
                    onChange({ type: 'weekdays', days });
                  }}
                >
                  <option value="">Rest</option>
                  {workouts.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name.trim() || 'Unnamed workout'}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </>
      )}

      {s?.type === 'rotation' && (
        <>
          <p class="muted">Train suggests the next workout in this order, whatever day you train.</p>
          <ol class="rotation">
            {s.order.map((id, i) => (
              <li key={`${i}-${id}`} class="ex-row">
                <span class="grow">
                  {i + 1}. {name(id)}
                </span>
                <div class="icon-row">
                  <button
                    type="button"
                    class="icon-btn"
                    disabled={i === 0}
                    aria-label={`Move ${name(id)} earlier`}
                    onClick={() => onChange({ type: 'rotation', order: swap(s.order, i, i - 1) })}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    disabled={i === s.order.length - 1}
                    aria-label={`Move ${name(id)} later`}
                    onClick={() => onChange({ type: 'rotation', order: swap(s.order, i, i + 1) })}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label={`Remove ${name(id)} from the rotation`}
                    onClick={() => onChange({ type: 'rotation', order: s.order.filter((_, j) => j !== i) })}
                  >
                    ×
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <label class="field">
            <span class="muted">Add to the rotation</span>
            <select
              value=""
              onChange={(e) => {
                const v = e.currentTarget.value;
                if (v) onChange({ type: 'rotation', order: [...s.order, v] });
              }}
            >
              <option value="">Choose a workout…</option>
              {workouts.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name.trim() || 'Unnamed workout'}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
    </article>
  );
}

function swap<T>(arr: T[], i: number, j: number): T[] {
  const out = [...arr];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
