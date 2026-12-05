import type { Entry, Exercise, Override, ProgressionMode, Session, SetLog, Unit } from './types.ts';
import { fmt } from './util.ts';

export interface Suggestion {
  weight: number;
  /** Plain-language explanation shown next to the suggestion. */
  reason: string;
  source: 'start' | 'override' | 'progression';
  increased: boolean;
  /** Amount added this time (0 when not increased). */
  amount: number;
}

/** A set counts only when ticked done with a valid rep count. */
export function isCompleted(s: SetLog): boolean {
  return s.done && typeof s.reps === 'number' && Number.isFinite(s.reps) && s.reps >= 0 && Number.isFinite(s.weight);
}

const reps = (s: SetLog): number => s.reps ?? 0;

/** Avoid float drift such as 20.1 + 0.2 = 20.300000000000001. */
const add = (a: number, b: number): number => Math.round((a + b) * 1000) / 1000;

/** Does a logged entry belong to this exercise? By id; by name only for legacy entries without an id. */
export function entryMatches(e: Entry, ex: Pick<Exercise, 'id' | 'name'>): boolean {
  return e.exerciseId ? e.exerciseId === ex.id : e.exercise === ex.name;
}

/**
 * Most recent finished session that has at least one completed set of this exercise.
 * Sessions without completed sets for it are skipped, so the previous one is used.
 */
export function lastCompleted(
  exercise: Pick<Exercise, 'id' | 'name'>,
  sessions: Session[],
): { session: Session; sets: SetLog[] } | undefined {
  const done = sessions
    .filter((s) => s.status === 'done')
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  for (const session of done) {
    const sets = session.entries
      .filter((e) => entryMatches(e, exercise))
      .flatMap((e) => e.sets)
      .filter(isCompleted);
    if (sets.length > 0) return { session, sets };
  }
  return undefined;
}

/**
 * Suggested weight for the next session of an exercise.
 *
 * Rule: take the highest weight used in the last completed session. If any completed
 * set at that weight reached repMax ("any" mode), or every completed set did ("all"
 * mode), the next weight is that weight + increment. Otherwise it stays the same.
 * The increase only ever applies to the next session; weights inside a session being
 * logged are never changed automatically. A manual override newer than the last
 * session wins, and expires once a session with this exercise is saved.
 */
export function nextWeight(
  ex: Exercise,
  sessions: Session[],
  override?: Override,
  mode: ProgressionMode = 'any',
  unit: Unit = 'kg',
): Suggestion {
  const last = lastCompleted(ex, sessions);

  if (override && override.exercise === ex.id && (!last || override.setAt > last.session.date)) {
    return { weight: override.weight, reason: 'Set manually for this session', source: 'override', increased: false, amount: 0 };
  }

  if (!last) {
    return { weight: ex.start, reason: ex.kind === 'weight' ? 'Starting weight' : 'First session', source: 'start', increased: false, amount: 0 };
  }

  const top = Math.max(...last.sets.map((s) => s.weight));
  const topSets = last.sets.filter((s) => s.weight === top);
  const hit =
    mode === 'all'
      ? // Every planned set must be done and at the top of the range, not just the ones ticked.
        last.sets.length >= ex.sets && last.sets.every((s) => reps(s) >= ex.repMax)
      : topSets.some((s) => reps(s) >= ex.repMax);
  const u = ` ${unit}`;

  // Timed exercises never change automatically: hold longer or make it harder yourself.
  if (ex.kind === 'time') {
    const reason = hit ? 'Top of range reached: hold longer or make it harder' : `Keep going: aim for ${ex.repMax} s`;
    return { weight: top, reason, source: 'progression', increased: false, amount: 0 };
  }

  if (hit && ex.increment > 0) {
    const next = add(top, ex.increment);
    const best = Math.max(...topSets.map(reps));
    const why = mode === 'all' ? `All sets hit ${ex.repMax}+ reps` : `${best} reps at ${fmt(top)}${u}`;
    return { weight: next, reason: `${why} → ${fmt(next)}${u}`, source: 'progression', increased: true, amount: ex.increment };
  }

  if (hit) {
    return { weight: top, reason: 'Top of range reached: add weight or reps', source: 'progression', increased: false, amount: 0 };
  }

  const reason =
    ex.increment === 0 || top === 0
      ? `Keep going: aim for ${ex.repMax} reps`
      : `Keep going: hit ${ex.repMax} reps at ${fmt(top)}${u} to go up`;
  return { weight: top, reason, source: 'progression', increased: false, amount: 0 };
}
