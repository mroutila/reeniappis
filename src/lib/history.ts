import { isCompleted } from './progression.ts';
import type { Plan, Session, SetLog } from './types.ts';

/** One finished session of one exercise, reduced to the numbers the charts need. */
export interface SeriesPoint {
  sessionId: string;
  date: string;
  workoutName: string;
  sets: SetLog[];
  topWeight: number;
  /** Best estimated 1-rep max across the sets (Epley). */
  e1rm: number;
  /** Sum of weight × reps over completed sets. */
  volume: number;
  totalReps: number;
  /** Top weight went up compared with the previous session of this exercise. */
  increased: boolean;
}

export type Measure = 'top' | 'e1rm' | 'volume' | 'reps';

export const MEASURES: Record<Measure, { label: string; short: string; hasUnit: boolean }> = {
  top: { label: 'Top-set weight', short: 'Top set', hasUnit: true },
  e1rm: { label: 'Estimated 1-rep max', short: 'Est. 1RM', hasUnit: true },
  volume: { label: 'Volume (weight × reps)', short: 'Volume', hasUnit: true },
  reps: { label: 'Total reps', short: 'Total reps', hasUnit: false },
};

/** Epley formula: weight × (1 + reps / 30). */
export function epley(weight: number, reps: number): number {
  return weight * (1 + reps / 30);
}

const round = (n: number, d = 2): number => Math.round(n * 10 ** d) / 10 ** d;

/** Finished sessions of one exercise, oldest first, with only completed sets counted. */
export function exerciseSeries(exercise: string, sessions: Session[]): SeriesPoint[] {
  const done = sessions
    .filter((s) => s.status === 'done')
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const out: SeriesPoint[] = [];
  for (const s of done) {
    const sets = s.entries
      .filter((e) => e.exercise === exercise)
      .flatMap((e) => e.sets)
      .filter(isCompleted);
    if (sets.length === 0) continue;
    const reps = (x: SetLog) => x.reps ?? 0;
    const topWeight = Math.max(...sets.map((x) => x.weight));
    const prev = out.at(-1);
    out.push({
      sessionId: s.id,
      date: s.date,
      workoutName: s.workoutName,
      sets,
      topWeight,
      e1rm: round(Math.max(...sets.map((x) => epley(x.weight, reps(x))))),
      volume: round(sets.reduce((sum, x) => sum + x.weight * reps(x), 0)),
      totalReps: sets.reduce((sum, x) => sum + reps(x), 0),
      increased: prev !== undefined && topWeight > prev.topWeight,
    });
  }
  return out;
}

export function valueOf(p: SeriesPoint, m: Measure): number {
  return m === 'top' ? p.topWeight : m === 'e1rm' ? p.e1rm : m === 'volume' ? p.volume : p.totalReps;
}

/** Bodyweight-only exercises (top weight always 0) only get the reps chart; weight charts would be flat zero. */
export function measuresFor(series: SeriesPoint[]): Measure[] {
  return series.length > 0 && series.every((p) => p.topWeight === 0) ? ['reps'] : ['top', 'e1rm', 'volume'];
}

/** Exercises that have history: plan order first, then any others (e.g. from an older plan) A–Z. */
export function exerciseNames(sessions: Session[], plan: Plan | null): string[] {
  const logged = new Set<string>();
  for (const s of sessions) {
    if (s.status !== 'done') continue;
    for (const e of s.entries) if (e.sets.some(isCompleted)) logged.add(e.exercise);
  }
  const ordered: string[] = [];
  for (const w of plan?.workouts ?? []) {
    for (const x of w.exercises) {
      if (logged.has(x.name) && !ordered.includes(x.name)) ordered.push(x.name);
    }
  }
  const rest = [...logged].filter((n) => !ordered.includes(n)).sort((a, b) => a.localeCompare(b));
  return [...ordered, ...rest];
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
