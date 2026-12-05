import type { Exercise, Plan, Unit, Workout } from './types.ts';
import { inferKind, isKind } from './kind.ts';
import { scheduleFromJson, scheduleToJson } from './schedule.ts';
import { uid } from './util.ts';

export type ParseResult = { ok: true; plan: Plan } | { ok: false; errors: string[] };

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Accepts [8, 10] or "8-10" (also "8 – 10"). Returns null when invalid. */
export function parseReps(v: unknown): [number, number] | null {
  let a: unknown;
  let b: unknown;
  if (Array.isArray(v) && v.length === 2) {
    [a, b] = v;
  } else if (typeof v === 'string') {
    const m = v.trim().match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (!m) return null;
    a = Number(m[1]);
    b = Number(m[2]);
  } else {
    return null;
  }
  if (!isNum(a) || !isNum(b) || !Number.isInteger(a) || !Number.isInteger(b)) return null;
  if (a < 1 || b < a) return null;
  return [a, b];
}

const optId = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
export const MAX_NOTE = 300;
/** Guards against typos like "sets": 300000 that would freeze the app. */
export const MAX_SETS = 20;
export const MAX_REPS = 1000;

/**
 * Validate and normalise an imported plan. Accepts JSON text or an already-parsed object.
 * All problems are collected so the user can fix them in one go; nothing is saved on error.
 *
 * Ids: an `id` in the file is kept. Otherwise exercises with the same name share one id, and a
 * name found in `known` (lower-cased name → id, from history) reuses that id, so re-importing a
 * plan keeps its charts.
 */
export function parsePlan(input: unknown, now: Date = new Date(), known: Map<string, string> = new Map()): ParseResult {
  let data: unknown = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input);
    } catch (e) {
      return { ok: false, errors: [`This isn't valid JSON: ${(e as Error).message}`] };
    }
  }
  if (!isObj(data)) {
    return { ok: false, errors: ['The plan must be a JSON object with "name" and "workouts".'] };
  }

  const errors: string[] = [];
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!name) errors.push('Plan: "name" is missing.');

  let unit: Unit = 'kg';
  if (data.unit !== undefined) {
    if (data.unit === 'kg' || data.unit === 'lb') unit = data.unit;
    else errors.push('Plan: "unit" must be "kg" or "lb".');
  }

  const workouts: Workout[] = [];
  const idByName = new Map<string, string>();
  const exerciseId = (name: string, fromFile: string | undefined): string => {
    const key = name.toLowerCase();
    const id = fromFile ?? idByName.get(key) ?? known.get(key) ?? uid();
    if (!idByName.has(key)) idByName.set(key, id);
    return id;
  };
  if (!Array.isArray(data.workouts) || data.workouts.length === 0) {
    errors.push('Plan: "workouts" must be a list with at least one workout.');
  } else {
    data.workouts.forEach((w: unknown, wi: number) => {
      const wName = isObj(w) && typeof w.name === 'string' ? w.name.trim() : '';
      const wLabel = wName || `Workout ${wi + 1}`;
      if (!isObj(w)) {
        errors.push(`${wLabel}: must be an object with "name" and "exercises".`);
        return;
      }
      if (!wName) errors.push(`${wLabel}: "name" is missing.`);
      if (!Array.isArray(w.exercises) || w.exercises.length === 0) {
        errors.push(`${wLabel}: "exercises" must be a list with at least one exercise.`);
        return;
      }
      const exercises: Exercise[] = [];
      w.exercises.forEach((x: unknown, ei: number) => {
        const xName = isObj(x) && typeof x.name === 'string' ? x.name.trim() : '';
        const at = `${wLabel}, exercise ${ei + 1}${xName ? ` (${xName})` : ''}`;
        if (!isObj(x)) {
          errors.push(`${at}: must be an object.`);
          return;
        }
        const before = errors.length;
        if (!xName) errors.push(`${at}: missing name.`);
        if (!isNum(x.sets) || !Number.isInteger(x.sets) || x.sets < 1 || x.sets > MAX_SETS) {
          errors.push(`${at}: "sets" must be a whole number from 1 to ${MAX_SETS}.`);
        }
        const range = x.reps === undefined ? null : parseReps(x.reps);
        if (x.reps === undefined) errors.push(`${at}: missing rep range.`);
        else if (!range) errors.push(`${at}: "reps" must look like [8, 10] or "8-10", with min ≤ max.`);
        else if (range[1] > MAX_REPS) errors.push(`${at}: "reps" can be at most ${MAX_REPS}.`);
        if (!isNum(x.increment) || x.increment < 0) errors.push(`${at}: "increment" must be a number of 0 or more.`);
        if (!isNum(x.start) || x.start < 0) errors.push(`${at}: "start" must be a number of 0 or more.`);
        if (x.kind !== undefined && !isKind(x.kind)) errors.push(`${at}: "kind" must be "weight", "bodyweight" or "time".`);
        if (x.notes !== undefined && typeof x.notes !== 'string') errors.push(`${at}: "notes" must be text.`);
        else if (typeof x.notes === 'string' && x.notes.length > MAX_NOTE) errors.push(`${at}: notes can be at most ${MAX_NOTE} characters.`);
        if (errors.length === before && range) {
          const kind = isKind(x.kind) ? x.kind : inferKind({ name: xName, increment: x.increment as number, start: x.start as number });
          const notes = typeof x.notes === 'string' ? x.notes.trim() : '';
          exercises.push({
            id: exerciseId(xName, optId(x.id)),
            name: xName,
            kind,
            ...(notes ? { notes } : {}),
            sets: x.sets as number,
            repMin: range[0],
            repMax: range[1],
            // Timed exercises never increase automatically.
            increment: kind === 'time' ? 0 : (x.increment as number),
            start: x.start as number,
          });
        }
      });
      const wNotes = typeof w.notes === 'string' ? w.notes.trim() : '';
      if (wNotes.length > MAX_NOTE) errors.push(`${wLabel}: notes can be at most ${MAX_NOTE} characters.`);
      workouts.push({ id: optId(w.id) ?? uid(), name: wName, ...(wNotes ? { notes: wNotes } : {}), exercises });
    });
  }

  if (errors.length > 0) return { ok: false, errors };
  const sched = scheduleFromJson(data.schedule, workouts);
  if (sched.errors.length > 0) return { ok: false, errors: sched.errors };
  return {
    ok: true,
    plan: { id: uid(), name, unit, importedAt: now.toISOString(), workouts, ...(sched.schedule ? { schedule: sched.schedule } : {}) },
  };
}

/** The plan as a plain object in the import format (ids kept, so re-importing keeps history links). */
export function planToObject(plan: Plan) {
  const schedule = scheduleToJson(plan);
  return {
    name: plan.name,
    unit: plan.unit,
    ...(schedule ? { schedule } : {}),
    workouts: plan.workouts.map((w) => ({
      id: w.id,
      name: w.name,
      ...(w.notes ? { notes: w.notes } : {}),
      exercises: w.exercises.map((x) => ({
        id: x.id,
        name: x.name,
        kind: x.kind,
        ...(x.notes ? { notes: x.notes } : {}),
        sets: x.sets,
        reps: [x.repMin, x.repMax],
        increment: x.increment,
        start: x.start,
      })),
    })),
  };
}

/** The plan as JSON text in the same format the importer accepts (no internal plan id or import date). */
export function planToJson(plan: Plan): string {
  return JSON.stringify(planToObject(plan), null, 2) + '\n';
}

/** Safe file name from a plan name: "Marathon prep: strength" → "marathon-prep-strength.json". */
export function planFileName(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'plan'}.json`;
}
