import type { Exercise, ExerciseKind, SetLog } from './types.ts';
import { fmt } from './util.ts';

export const KINDS: { id: ExerciseKind; label: string }[] = [
  { id: 'weight', label: 'Weight × reps' },
  { id: 'bodyweight', label: 'Bodyweight reps' },
  { id: 'time', label: 'Timed (seconds)' },
];

export const isKind = (v: unknown): v is ExerciseKind => v === 'weight' || v === 'bodyweight' || v === 'time';

/** Best guess for data saved before exercise types existed. */
export function inferKind(x: { name: string; increment: number; start: number }): ExerciseKind {
  if (/\(\s*s(ec(ond)?s?)?\s*\)|\bseconds?\b/i.test(x.name)) return 'time';
  if (x.increment === 0 && x.start === 0) return 'bodyweight';
  return 'weight';
}

/** "8–10" or "30–45 s". */
export function rangeLabel(ex: Pick<Exercise, 'kind' | 'repMin' | 'repMax'>): string {
  const r = ex.repMin === ex.repMax ? `${ex.repMin}` : `${ex.repMin}–${ex.repMax}`;
  return ex.kind === 'time' ? `${r} s` : r;
}

/** Column header for the reps field. */
export const repsHeader = (kind: ExerciseKind | undefined): string => (kind === 'time' ? 'Sec' : 'Reps');

/** Column header for the weight field. Bodyweight and timed log added weight. */
export const weightHeader = (kind: ExerciseKind | undefined, unit: string): string =>
  kind === 'bodyweight' || kind === 'time' ? `+${unit}` : unit;

/** A weight to display, e.g. "62.5 kg", "Bodyweight", "BW + 5 kg". */
export function weightLabel(weight: number, kind: ExerciseKind | undefined, unit: string): string {
  if (kind === 'bodyweight' || kind === 'time') return weight > 0 ? `BW + ${fmt(weight)} ${unit}` : 'Bodyweight';
  return `${fmt(weight)} ${unit}`;
}

/**
 * One logged set, compactly: "60×10", "10", "+5×8", "45 s", "+5 · 45 s". With `unit`, added
 * weight on bodyweight/timed sets carries it ("+5 kg×8"); plain weight sets never do (the list
 * shows the unit once).
 */
export function setLabel(s: SetLog, kind: ExerciseKind | undefined, unit = ''): string {
  const r = s.reps ?? 0;
  const added = `+${fmt(s.weight)}${unit ? ` ${unit}` : ''}`;
  if (kind === 'time') return s.weight > 0 ? `${added} · ${r} s` : `${r} s`;
  if (kind === 'bodyweight') return s.weight > 0 ? `${added}×${r}` : `${r}`;
  return `${fmt(s.weight)}×${r}`;
}
