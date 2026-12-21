import { useState } from 'preact/hooks';
import { Badge } from '../components/Badge.tsx';
import { Confirm } from '../components/Confirm.tsx';
import { NumInput } from '../components/NumInput.tsx';
import { Welcome } from './Welcome.tsx';
import type { Data } from '../lib/db.ts';
import { discardSession, finishSession } from '../lib/db.ts';
import { nextWeight, type Suggestion } from '../lib/progression.ts';
import { addSet, applyWeightToOpenSets, startSession } from '../lib/session.ts';
import type { DayKey, Entry, Exercise, Override, Plan, Session, SetLog, Unit, Workout } from '../lib/types.ts';
import { rangeLabel, repsHeader, weightHeader, weightLabel } from '../lib/kind.ts';
import { DAYS, planOfSession, type ScheduleStatus, scheduleStatus } from '../lib/schedule.ts';

interface Props {
  data: Data;
  onDraft: (s: Session) => void;
  onOverride: (o: Override) => void;
  reload: () => Promise<unknown>;
  goPlan: (intent?: 'new') => void;
}

export function Train({ data, onDraft, onOverride, reload, goPlan }: Props) {
  const { plan, sessions, overrides, settings } = data;
  if (!plan) {
    return <Welcome data={data} reload={reload} onCreate={() => goPlan('new')} onImport={() => goPlan()} />;
  }
  const plans = data.activePlans.length ? data.activePlans : [plan];
  const solo = plans.length === 1;
  // One plan: the unit setting, as before. Two plans: each plan's own unit.
  const unitOf = (p: Plan): Unit => (solo ? settings.unit : p.unit);
  const suggestIn = (unit: Unit) => (ex: Exercise) =>
    nextWeight(ex, sessions, overrides.find((o) => o.exercise === ex.id), settings.progressionMode, unit);

  const draft = sessions.find((s) => s.status === 'draft');
  if (draft) {
    const from = planOfSession(draft, plans) ?? planOfSession(draft, data.plans) ?? plan;
    const unit = draft.unit ?? unitOf(from);
    return <Logger draft={draft} plan={from} suggest={suggestIn(unit)} unit={unit} onDraft={onDraft} onOverride={onOverride} reload={reload} />;
  }

  const today = plans.map((p) => ({ plan: p, status: scheduleStatus(p, sessions) }));
  const anyDone = today.some((t) => t.status.kind === 'done');

  return (
    <section>
      {today.map(({ plan: p, status }) => (
        <PlanToday
          key={p.id}
          plan={p}
          status={status}
          solo={solo}
          otherDone={anyDone && status.kind !== 'done'}
          suggest={suggestIn(unitOf(p))}
          unit={unitOf(p)}
          onStart={(w) => onDraft(startSession(w, sessions, overrides, settings.progressionMode, unitOf(p), new Date(), p.id))}
        />
      ))}
    </section>
  );
}

interface PlanTodayProps {
  plan: Plan;
  status: ScheduleStatus;
  /** The only active plan: shown as before, without the plan's name. */
  solo: boolean;
  /** Another active plan's workout is already done today. */
  otherDone: boolean;
  suggest: (ex: Exercise) => Suggestion;
  unit: Unit;
  onStart: (w: Workout) => void;
}

/** One active plan's part of Train: today's (or the next) workout, then its other workouts. */
function PlanToday({ plan, status, solo, otherDone, suggest, unit, onStart }: PlanTodayProps) {
  const featured = status.kind === 'today' || status.kind === 'next' ? status.workout : null;
  const others = plan.workouts.filter((w) => w.id !== featured?.id);
  const dayName = (d?: DayKey) => (d ? DAYS.find((x) => x.key === d)?.long : undefined);
  const eyebrow = (label: string) => (solo ? label : `${plan.name} · ${label}`);
  const featuredLabel = status.kind === 'today' ? (otherDone ? 'Also planned today' : 'Today') : 'Next up';

  const list = others.map((w) => <WorkoutPreview key={w.id} workout={w} suggest={suggest} unit={unit} onStart={() => onStart(w)} />);

  return (
    <div class={solo ? undefined : 'plan-today'}>
      {featured ? (
        <WorkoutPreview workout={featured} label={eyebrow(featuredLabel)} featured suggest={suggest} unit={unit} onStart={() => onStart(featured)} />
      ) : status.kind === 'rest' ? (
        <article class="card status-card">
          <p class="eyebrow">{eyebrow('Today')}</p>
          <h2 class="h">Rest day</h2>
          {status.next && (
            <p class="muted">
              Next: <strong>{status.next.workout.name}</strong> on {dayName(status.next.day)}.
            </p>
          )}
        </article>
      ) : status.kind === 'done' ? (
        <article class="card status-card done-card">
          <p class="eyebrow">{eyebrow('Today')}</p>
          <h2 class="h">✓ {status.workout.name} done</h2>
          {status.next && (
            <p class="muted">
              Next: <strong>{status.next.workout.name}</strong>
              {status.next.day ? ` on ${dayName(status.next.day)}` : ''}.
            </p>
          )}
        </article>
      ) : (
        <h2 class="h">{solo ? "Choose today's workout" : `Choose a workout from ${plan.name}`}</h2>
      )}

      {solo || status.kind === 'none' ? (
        <>
          {status.kind !== 'none' && others.length > 0 && <h3 class="section-title">{featured ? 'Other workouts' : 'Or pick a workout'}</h3>}
          {list}
        </>
      ) : (
        others.length > 0 && (
          <details class="other-workouts">
            <summary>
              Other workouts in {plan.name} ({others.length})
            </summary>
            {list}
          </details>
        )
      )}
    </div>
  );
}

interface PreviewProps {
  workout: Workout;
  label?: string;
  featured?: boolean;
  suggest: (ex: Exercise) => Suggestion;
  unit: Unit;
  onStart: () => void;
}

/** A workout with each exercise's suggested weight, and a Start button. */
function WorkoutPreview({ workout: w, label, featured = false, suggest, unit, onStart }: PreviewProps) {
  return (
    <article class={`card${featured ? ' featured' : ''}`}>
      {label && <p class="eyebrow">{label}</p>}
      <div class="card-head">
        {featured ? <h2 class="h">{w.name}</h2> : <h3>{w.name}</h3>}
        {!featured && (
          <button type="button" class="btn" onClick={onStart}>
            Start
          </button>
        )}
      </div>
      {w.notes && <p class="note">{w.notes}</p>}
      <ul class="preview">
        {w.exercises.map((ex, i) => {
          const s = suggest(ex);
          return (
            <li key={`${i}-${ex.id}`}>
              <span>{ex.name}</span>
              <span class="nowrap">
                <Badge s={s} unit={unit} />
                <span class="num">{weightLabel(s.weight, ex.kind, unit)}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {featured && (
        <button type="button" class="btn big start-big" onClick={onStart}>
          Start {w.name}
        </button>
      )}
    </article>
  );
}

interface LoggerProps {
  draft: Session;
  plan: Plan;
  suggest: (ex: Exercise) => Suggestion;
  unit: Unit;
  onDraft: (s: Session) => void;
  onOverride: (o: Override) => void;
  reload: () => Promise<unknown>;
}

function Logger({ draft, plan, suggest, unit, onDraft, onOverride, reload }: LoggerProps) {
  const [busy, setBusy] = useState(false);
  const workout =
    plan.workouts.find((w) => draft.workoutId !== undefined && w.id === draft.workoutId) ??
    plan.workouts.find((w) => w.name === draft.workoutName);
  const doneCount = draft.entries.flatMap((e) => e.sets).filter((s) => s.done).length;

  const setSet = (ei: number, si: number, patch: Partial<SetLog>) =>
    onDraft({
      ...draft,
      entries: draft.entries.map((e, i) =>
        i !== ei ? e : { ...e, sets: e.sets.map((s, j) => (j !== si ? s : { ...s, ...patch })) },
      ),
    });

  const finish = async () => {
    setBusy(true);
    try {
      await finishSession(draft);
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    await discardSession(draft);
    await reload();
  };

  const started = new Date(draft.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <section>
      <div class="session-head">
        <h2 class="h">{draft.workoutName}</h2>
        <span class="muted">Started {started}</span>
      </div>
      {workout?.notes && <p class="note">{workout.notes}</p>}

      {draft.entries.map((entry, ei) => {
        const ex =
          workout?.exercises.find((x) => x.id === entry.exerciseId) ?? workout?.exercises.find((x) => x.name === entry.exercise);
        return (
          <ExerciseCard
            key={`${ei}-${entry.exercise}`}
            entry={entry}
            ex={ex}
            suggestion={ex ? suggest(ex) : undefined}
            unit={unit}
            onSet={(si, patch) => setSet(ei, si, patch)}
            onAddSet={() => onDraft(addSet(draft, ei))}
            onOverride={(weight) => {
              onOverride({ exercise: entry.exerciseId ?? entry.exercise, weight, setAt: new Date().toISOString() });
              onDraft(applyWeightToOpenSets(draft, ei, weight));
            }}
          />
        );
      })}

      <div class="finish">
        <button type="button" class="btn big" disabled={busy || doneCount === 0} onClick={finish}>
          Finish workout
        </button>
        {doneCount === 0 && <p class="muted center">Tick at least one set to finish.</p>}
        <Confirm
          label="Discard workout"
          question="Discard this workout? The sets you logged will be lost."
          confirmLabel="Discard"
          onConfirm={discard}
        />
      </div>
    </section>
  );
}

interface CardProps {
  entry: Entry;
  ex: Exercise | undefined;
  suggestion: Suggestion | undefined;
  unit: Unit;
  onSet: (si: number, patch: Partial<SetLog>) => void;
  onAddSet: () => void;
  onOverride: (weight: number) => void;
}

function ExerciseCard({ entry, ex, suggestion: s, unit, onSet, onAddSet, onOverride }: CardProps) {
  const [editing, setEditing] = useState(false);
  const [newWeight, setNewWeight] = useState<number | null>(null);
  const allDone = entry.sets.length > 0 && entry.sets.every((x) => x.done);
  const kind = ex?.kind ?? 'weight';

  return (
    <article class={`card${allDone ? ' card-done' : ''}`}>
      <div class="card-head">
        <h3>{entry.exercise}</h3>
        {ex && (
          <span class="muted nowrap">
            {ex.sets} × {rangeLabel(ex)}
          </span>
        )}
      </div>
      {ex?.notes && <p class="note">{ex.notes}</p>}

      {s && (
        <div class="sug">
          <div class="sug-line">
            <button
              type="button"
              class="sug-w"
              aria-label={`Suggested: ${weightLabel(s.weight, kind, unit)}. Tap to change for this session.`}
              onClick={() => {
                setNewWeight(s.weight);
                setEditing(true);
              }}
            >
              {weightLabel(s.weight, kind, unit)}
            </button>
            <Badge s={s} unit={unit} />
            {s.source === 'override' && <span class="tag">Manual</span>}
          </div>
          <p class="reason">{s.reason}</p>
        </div>
      )}

      {editing && (
        <div class="override">
          <p class="muted">{kind === 'weight' ? 'Weight' : 'Added weight'} for this session ({unit})</p>
          <div class="row">
            <NumInput value={newWeight} onCommit={setNewWeight} label={`New weight for ${entry.exercise}`} />
            <button
              type="button"
              class="btn"
              disabled={newWeight == null}
              onClick={() => {
                if (newWeight != null) onOverride(newWeight);
                setEditing(false);
              }}
            >
              Use
            </button>
            <button type="button" class="btn ghost" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <div class="sets" role="table" aria-label={`${entry.exercise} sets`}>
        <div class="set-row head" role="row">
          <span role="columnheader">Set</span>
          <span role="columnheader">{weightHeader(kind, unit)}</span>
          <span role="columnheader">{repsHeader(kind)}</span>
          <span role="columnheader">
            <span class="sr-only">Done</span>
          </span>
        </div>
        {entry.sets.map((st, si) => (
          <div class={`set-row${st.done ? ' done' : ''}`} role="row" key={si}>
            <span class="set-n" role="cell">
              {si + 1}
            </span>
            <span role="cell">
              <NumInput
                value={st.weight}
                label={`Set ${si + 1} ${kind === 'weight' ? 'weight' : 'added weight'}`}
                onCommit={(v) => {
                  if (v != null) onSet(si, { weight: v });
                }}
              />
            </span>
            <span role="cell">
              <NumInput
                value={st.reps}
                integer
                label={`Set ${si + 1} ${kind === 'time' ? 'seconds' : 'reps'}`}
                placeholder={ex ? `${ex.repMin}–${ex.repMax}` : ''}
                onCommit={(v) => onSet(si, { reps: v, done: v == null ? false : st.done })}
              />
            </span>
            <span role="cell">
              <button
                type="button"
                class={`tick${st.done ? ' on' : ''}`}
                disabled={st.reps == null}
                aria-pressed={st.done}
                aria-label={`Set ${si + 1} done`}
                onClick={() => onSet(si, { done: !st.done })}
              >
                ✓
              </button>
            </span>
          </div>
        ))}
      </div>
      <button type="button" class="link" onClick={onAddSet}>
        + Add set
      </button>
    </article>
  );
}
