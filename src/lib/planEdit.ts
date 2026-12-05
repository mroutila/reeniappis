/** Pure editing actions for the plan editor. Each returns a new plan; nothing is mutated. */
import { MAX_NOTE, MAX_REPS, MAX_SETS } from './plan.ts';
import { scheduleErrors, withoutWorkout } from './schedule.ts';
import type { Exercise, ExerciseKind, Plan, Schedule, Session, Unit, Workout } from './types.ts';
import { uid } from './util.ts';

export interface KnownExercise {
  id: string;
  name: string;
}

const key = (name: string) => name.trim().toLowerCase();

/**
 * Exercise names the user has used, lower-cased name → {id, name}. Plan names win over history
 * names; within history the latest session's name wins. Used for suggestions and for linking a
 * newly added exercise to its existing history.
 */
export function knownExercises(plan: Plan | Plan[] | null, sessions: Session[]): Map<string, KnownExercise> {
  const plans = plan === null ? [] : Array.isArray(plan) ? plan : [plan];
  const out = new Map<string, KnownExercise>();
  const sorted = [...sessions].filter((s) => s.status === 'done').sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const s of sorted) {
    for (const e of s.entries) {
      if (e.exerciseId && e.exercise.trim()) out.set(key(e.exercise), { id: e.exerciseId, name: e.exercise });
    }
  }
  for (const p of plans) {
    for (const w of p.workouts) {
      for (const x of w.exercises) if (x.name.trim()) out.set(key(x.name), { id: x.id, name: x.name });
    }
  }
  return out;
}

/** Lower-cased name → id, the shape parsePlan takes for linking imports to history. */
export const knownIdMap = (known: Map<string, KnownExercise>): Map<string, string> =>
  new Map([...known].map(([k, v]) => [k, v.id]));

export function newPlan(unit: Unit, now: Date = new Date()): Plan {
  return { id: uid(), name: 'My plan', unit, importedAt: now.toISOString(), workouts: [{ id: uid(), name: 'Day A', exercises: [] }] };
}

export function blankExercise(): Exercise {
  return { id: uid(), name: '', kind: 'weight', sets: 3, repMin: 8, repMax: 10, increment: 2.5, start: 20 };
}

const mapWorkout = (p: Plan, wid: string, f: (w: Workout) => Workout): Plan => ({
  ...p,
  workouts: p.workouts.map((w) => (w.id === wid ? f(w) : w)),
});

/** Move an item one step up (-1) or down (+1). Out-of-range moves return the array unchanged. */
export function move<T>(arr: T[], index: number, dir: -1 | 1): T[] {
  const to = index + dir;
  if (index < 0 || index >= arr.length || to < 0 || to >= arr.length) return arr;
  const out = [...arr];
  [out[index], out[to]] = [out[to], out[index]];
  return out;
}

export const renamePlan = (p: Plan, name: string): Plan => ({ ...p, name });
export const setPlanUnit = (p: Plan, unit: Unit): Plan => ({ ...p, unit });

/** Adds "Day B", "Day C"… (the next letter not already used). */
export function addWorkout(p: Plan): { plan: Plan; workoutId: string } {
  const used = new Set(p.workouts.map((w) => w.name));
  let n = p.workouts.length;
  let name = `Day ${String.fromCharCode(65 + (n % 26))}`;
  while (used.has(name)) name = `Day ${String.fromCharCode(65 + (++n % 26))}${n >= 26 ? Math.floor(n / 26) : ''}`;
  const w: Workout = { id: uid(), name, exercises: [] };
  return { plan: { ...p, workouts: [...p.workouts, w] }, workoutId: w.id };
}

export const renameWorkout = (p: Plan, wid: string, name: string): Plan => mapWorkout(p, wid, (w) => ({ ...w, name }));
export function removeWorkout(p: Plan, wid: string): Plan {
  const schedule = withoutWorkout(p.schedule, wid);
  const { schedule: _old, ...rest } = p;
  return { ...rest, ...(schedule ? { schedule } : {}), workouts: p.workouts.filter((w) => w.id !== wid) };
}

/** Set or clear (undefined) the plan's schedule. */
export function setSchedule(p: Plan, schedule: Schedule | undefined): Plan {
  const { schedule: _old, ...rest } = p;
  return schedule ? { ...rest, schedule } : rest;
}
export function moveWorkout(p: Plan, wid: string, dir: -1 | 1): Plan {
  return { ...p, workouts: move(p.workouts, p.workouts.findIndex((w) => w.id === wid), dir) };
}

export function addExercise(p: Plan, wid: string, ex: Exercise = blankExercise()): { plan: Plan; index: number } {
  let index = -1;
  const plan = mapWorkout(p, wid, (w) => {
    index = w.exercises.length;
    return { ...w, exercises: [...w.exercises, ex] };
  });
  return { plan, index };
}

export type ExerciseFields = Partial<Pick<Exercise, 'sets' | 'repMin' | 'repMax' | 'increment' | 'start' | 'notes'>>;

/**
 * Change an exercise's type, in every workout it appears in (it's one exercise). Sensible
 * defaults come along: timed never increases, and new bodyweight/timed moves start with no
 * added weight. Rep range defaults switch between reps and seconds when they still hold defaults.
 */
export function setExerciseKind(p: Plan, wid: string, index: number, kind: ExerciseKind): Plan {
  const target = p.workouts.find((w) => w.id === wid)?.exercises[index];
  if (!target || target.kind === kind) return p;
  const apply = (x: Exercise): Exercise => {
    const next: Exercise = { ...x, kind };
    if (kind === 'time') {
      next.increment = 0;
      next.start = 0;
      if (x.repMin === 8 && x.repMax === 10) Object.assign(next, { repMin: 30, repMax: 45 });
    } else if (kind === 'bodyweight') {
      next.increment = 0;
      next.start = 0;
      if (x.kind === 'time' && x.repMin === 30 && x.repMax === 45) Object.assign(next, { repMin: 8, repMax: 12 });
    } else if (x.kind === 'time' && x.repMin === 30 && x.repMax === 45) {
      Object.assign(next, { repMin: 8, repMax: 10 });
    }
    return next;
  };
  return { ...p, workouts: p.workouts.map((w) => ({ ...w, exercises: w.exercises.map((x) => (x.id === target.id ? apply(x) : x)) })) };
}

/** Trim notes and drop empty ones before saving. */
export function cleanNotes(p: Plan): Plan {
  const tidy = <T extends { notes?: string }>(o: T): T => {
    const n = (o.notes ?? '').trim();
    const { notes: _drop, ...rest } = o;
    return (n ? { ...rest, notes: n } : rest) as T;
  };
  return { ...p, workouts: p.workouts.map((w) => tidy({ ...w, exercises: w.exercises.map(tidy) })) };
}

export const setWorkoutNotes = (p: Plan, wid: string, notes: string): Plan => mapWorkout(p, wid, (w) => ({ ...w, notes }));

export function updateExercise(p: Plan, wid: string, index: number, patch: ExerciseFields): Plan {
  return mapWorkout(p, wid, (w) => ({ ...w, exercises: w.exercises.map((x, i) => (i === index ? { ...x, ...patch } : x)) }));
}

/**
 * Rename an exercise. `everywhere` renames every slot with the same id (the same exercise in
 * other workouts), keeping its history. For an exercise just added, rename only that slot.
 */
export function renameExercise(p: Plan, wid: string, index: number, name: string, everywhere: boolean): Plan {
  const target = p.workouts.find((w) => w.id === wid)?.exercises[index];
  if (!target) return p;
  if (!everywhere) {
    return mapWorkout(p, wid, (w) => ({ ...w, exercises: w.exercises.map((x, i) => (i === index ? { ...x, name } : x)) }));
  }
  return {
    ...p,
    workouts: p.workouts.map((w) => ({ ...w, exercises: w.exercises.map((x) => (x.id === target.id ? { ...x, name } : x)) })),
  };
}

export function removeExercise(p: Plan, wid: string, index: number): Plan {
  return mapWorkout(p, wid, (w) => ({ ...w, exercises: w.exercises.filter((_, i) => i !== index) }));
}

export function moveExercise(p: Plan, wid: string, index: number, dir: -1 | 1): Plan {
  return mapWorkout(p, wid, (w) => ({ ...w, exercises: move(w.exercises, index, dir) }));
}

/**
 * Exercises added in this editing session (their ids are in `fresh`) whose name matches an
 * exercise the user already has get that exercise's id, so they join its history.
 * Matches come from the rest of the plan and from history.
 */
export function linkFreshExercises(p: Plan, fresh: Set<string>, history: Map<string, KnownExercise>): Plan {
  const inPlan = new Map<string, string>();
  for (const w of p.workouts) for (const x of w.exercises) if (!fresh.has(x.id) && x.name.trim()) inPlan.set(key(x.name), x.id);
  const firstFresh = new Map<string, string>();
  return {
    ...p,
    workouts: p.workouts.map((w) => ({
      ...w,
      exercises: w.exercises.map((x) => {
        if (!fresh.has(x.id) || !x.name.trim()) return x;
        const k = key(x.name);
        const id = inPlan.get(k) ?? history.get(k)?.id ?? firstFresh.get(k) ?? x.id;
        if (!firstFresh.has(k)) firstFresh.set(k, id);
        return id === x.id ? x : { ...x, id };
      }),
    })),
  };
}

const isWhole = (n: number) => Number.isInteger(n);

/** Problems that stop the plan from being saved, in plain language. Empty = OK. */
export function validatePlan(p: Plan): string[] {
  const errors: string[] = [];
  if (!p.name.trim()) errors.push('Give the plan a name.');
  if (p.workouts.length === 0) errors.push('Add at least one workout.');

  const workoutNames = new Map<string, number>();
  const exerciseIds = new Map<string, string>();
  const reported = new Set<string>();

  p.workouts.forEach((w, wi) => {
    const wLabel = w.name.trim() || `Workout ${wi + 1}`;
    if (!w.name.trim()) errors.push(`Workout ${wi + 1}: give it a name.`);
    else {
      const k = key(w.name);
      workoutNames.set(k, (workoutNames.get(k) ?? 0) + 1);
    }
    if (w.exercises.length === 0) errors.push(`${wLabel}: add at least one exercise.`);
    if ((w.notes ?? '').length > MAX_NOTE) errors.push(`${wLabel}: notes can be at most ${MAX_NOTE} characters.`);
    w.exercises.forEach((x, xi) => {
      const at = `${wLabel}, ${x.name.trim() || `exercise ${xi + 1}`}`;
      if (!x.name.trim()) errors.push(`${wLabel}, exercise ${xi + 1}: give it a name.`);
      if (!isWhole(x.sets) || x.sets < 1 || x.sets > MAX_SETS) errors.push(`${at}: sets must be a whole number from 1 to ${MAX_SETS}.`);
      if (!isWhole(x.repMin) || !isWhole(x.repMax) || x.repMin < 1) errors.push(`${at}: reps must be whole numbers of 1 or more.`);
      else if (x.repMax < x.repMin) errors.push(`${at}: the top of the rep range is below the bottom.`);
      else if (x.repMax > MAX_REPS) errors.push(`${at}: the rep range can go up to ${MAX_REPS} at most.`);
      if (!(x.increment >= 0)) errors.push(`${at}: the increase can't be negative.`);
      if (!(x.start >= 0)) errors.push(`${at}: the starting weight can't be negative.`);
      if ((x.notes ?? '').length > MAX_NOTE) errors.push(`${at}: notes can be at most ${MAX_NOTE} characters.`);
      if (x.name.trim()) {
        const k = key(x.name);
        const other = exerciseIds.get(k);
        if (other && other !== x.id && !reported.has(k)) {
          errors.push(`Two different exercises are called "${x.name.trim()}". Rename one so their histories stay apart.`);
          reported.add(k);
        }
        if (!other) exerciseIds.set(k, x.id);
      }
    });
  });
  errors.push(...scheduleErrors(p));
  for (const [k, count] of workoutNames) {
    if (count > 1) errors.push(`Two workouts are called "${p.workouts.find((w) => key(w.name) === k)?.name.trim()}". Give each a different name.`);
  }
  return errors;
}
