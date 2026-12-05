import { nextWeight } from './progression.ts';
import type { Override, ProgressionMode, Session, Unit, Workout } from './types.ts';
import { uid } from './util.ts';

/** New draft session with every set pre-filled at the suggested weight. */
export function startSession(
  workout: Workout,
  sessions: Session[],
  overrides: Override[],
  mode: ProgressionMode,
  unit: Unit,
  now: Date = new Date(),
): Session {
  return {
    id: uid(),
    date: now.toISOString(),
    workoutId: workout.id,
    workoutName: workout.name,
    status: 'draft',
    entries: workout.exercises.map((ex) => {
      const s = nextWeight(ex, sessions, overrides.find((o) => o.exercise === ex.id), mode, unit);
      return {
        exerciseId: ex.id,
        exercise: ex.name,
        sets: Array.from({ length: ex.sets }, () => ({ weight: s.weight, reps: null, done: false })),
      };
    }),
  };
}

/** Set the weight of every set not yet ticked done in one entry (used by manual override). */
export function applyWeightToOpenSets(session: Session, entryIndex: number, weight: number): Session {
  return {
    ...session,
    entries: session.entries.map((e, i) =>
      i !== entryIndex ? e : { ...e, sets: e.sets.map((s) => (s.done ? s : { ...s, weight })) },
    ),
  };
}

/** Append a set copying the last set's weight. */
export function addSet(session: Session, entryIndex: number): Session {
  return {
    ...session,
    entries: session.entries.map((e, i) =>
      i !== entryIndex ? e : { ...e, sets: [...e.sets, { weight: e.sets.at(-1)?.weight ?? 0, reps: null, done: false }] },
    ),
  };
}
