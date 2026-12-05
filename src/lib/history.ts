import { entryMatches, isCompleted } from './progression.ts';
import type { Exercise, ExerciseKind, Plan, Session, SetLog, Unit } from './types.ts';

/** One finished session of one exercise, reduced to the numbers the charts need. */
export interface SeriesPoint {
  sessionId: string;
  date: string;
  /** Unit the session was logged in, when recorded. */
  unit?: Unit;
  workoutName: string;
  sets: SetLog[];
  topWeight: number;
  /** Best estimated 1-rep max across the sets (Epley). */
  e1rm: number;
  /** Sum of weight × reps over completed sets. */
  volume: number;
  totalReps: number;
  /** Most reps (or seconds) in one set. */
  bestReps: number;
  /** Top weight went up compared with the previous session of this exercise. */
  increased: boolean;
}

export type Measure = 'top' | 'e1rm' | 'volume' | 'best' | 'reps';

export const MEASURES: Record<Measure, { label: string; short: string; hasUnit: boolean }> = {
  top: { label: 'Top-set weight', short: 'Top set', hasUnit: true },
  e1rm: { label: 'Estimated 1-rep max', short: 'Est. 1RM', hasUnit: true },
  volume: { label: 'Volume (weight × reps)', short: 'Volume', hasUnit: true },
  best: { label: 'Best set (reps)', short: 'Best set', hasUnit: false },
  reps: { label: 'Total reps', short: 'Total reps', hasUnit: false },
};

/** Measure names, worded for timed exercises where "reps" are seconds. */
export function measureMeta(m: Measure, kind: ExerciseKind | undefined): { label: string; short: string; hasUnit: boolean } {
  if (kind === 'time' && m === 'best') return { label: 'Longest hold (seconds)', short: 'Longest', hasUnit: false };
  if (kind === 'time' && m === 'reps') return { label: 'Total time (seconds)', short: 'Total time', hasUnit: false };
  return MEASURES[m];
}

/** Epley formula: weight × (1 + reps / 30). */
export function epley(weight: number, reps: number): number {
  return weight * (1 + reps / 30);
}

const round = (n: number, d = 2): number => Math.round(n * 10 ** d) / 10 ** d;

/** Finished sessions of one exercise, oldest first, with only completed sets counted. */
export function exerciseSeries(exercise: Pick<Exercise, 'id' | 'name'>, sessions: Session[]): SeriesPoint[] {
  const done = sessions
    .filter((s) => s.status === 'done')
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const out: SeriesPoint[] = [];
  for (const s of done) {
    const sets = s.entries
      .filter((e) => entryMatches(e, exercise))
      .flatMap((e) => e.sets)
      .filter(isCompleted);
    if (sets.length === 0) continue;
    const reps = (x: SetLog) => x.reps ?? 0;
    const topWeight = Math.max(...sets.map((x) => x.weight));
    const prev = out.at(-1);
    out.push({
      sessionId: s.id,
      date: s.date,
      ...(s.unit ? { unit: s.unit } : {}),
      workoutName: s.workoutName,
      sets,
      topWeight,
      e1rm: round(Math.max(...sets.map((x) => epley(x.weight, reps(x))))),
      volume: round(sets.reduce((sum, x) => sum + x.weight * reps(x), 0)),
      totalReps: sets.reduce((sum, x) => sum + reps(x), 0),
      bestReps: Math.max(...sets.map(reps)),
      increased: prev !== undefined && topWeight > prev.topWeight,
    });
  }
  return out;
}

export function valueOf(p: SeriesPoint, m: Measure): number {
  return m === 'top' ? p.topWeight : m === 'e1rm' ? p.e1rm : m === 'volume' ? p.volume : m === 'best' ? p.bestReps : p.totalReps;
}

/**
 * Charts that make sense for an exercise. Timed and unweighted bodyweight exercises get reps (or
 * seconds) charts; weight charts would be flat zero. Weighted ones get the weight charts.
 */
export function measuresFor(series: SeriesPoint[], kind?: ExerciseKind): Measure[] {
  if (kind === 'time') return ['best', 'reps'];
  const unweighted = series.length > 0 && series.every((p) => p.topWeight === 0);
  if (unweighted) return ['best', 'reps'];
  return ['top', 'e1rm', 'volume'];
}

export interface ExerciseRef {
  id: string;
  name: string;
}

/**
 * Exercises with logged history, as {id, name}. Plan order first (with the plan's current name,
 * so renames show), then exercises only in history (e.g. from an older plan) A–Z by latest name.
 */
export function exerciseList(sessions: Session[], plan: Plan | null): ExerciseRef[] {
  const latestName = new Map<string, { name: string; date: string }>();
  for (const s of sessions) {
    if (s.status !== 'done') continue;
    for (const e of s.entries) {
      if (!e.sets.some(isCompleted)) continue;
      const id = e.exerciseId ?? e.exercise;
      const prev = latestName.get(id);
      if (!prev || s.date > prev.date) latestName.set(id, { name: e.exercise, date: s.date });
    }
  }
  const out: ExerciseRef[] = [];
  const seen = new Set<string>();
  for (const w of plan?.workouts ?? []) {
    for (const x of w.exercises) {
      if (latestName.has(x.id) && !seen.has(x.id)) {
        out.push({ id: x.id, name: x.name });
        seen.add(x.id);
      }
    }
  }
  const rest = [...latestName.entries()]
    .filter(([id]) => !seen.has(id))
    .map(([id, v]) => ({ id, name: v.name }))
    .sort((x, y) => x.name.localeCompare(y.name));
  return [...out, ...rest];
}

/** Round axis ticks (1, 2, 2.5, 5 × 10ⁿ steps) covering [min, max]. Never below 0 for non-negative data. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  let lo = min;
  let hi = max;
  if (lo === hi) {
    const pad = Math.abs(lo) * 0.1 || 1;
    lo -= pad;
    hi += pad;
  }
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  let start = Math.floor(lo / step) * step;
  if (min >= 0 && start < 0) start = 0;
  const end = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(round(v, 6));
  return ticks;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** ISO timestamp → local "YYYY-MM-DD" for <input type="date">. */
export function toDateInput(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Move an ISO timestamp to another local calendar day, keeping its time of day. Null if the input is invalid. */
export function withDateInput(iso: string, ymd: string): string | null {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(iso);
  d.setFullYear(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
