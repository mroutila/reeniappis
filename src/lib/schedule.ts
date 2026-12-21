import type { DayKey, Plan, Schedule, Session, Workout } from './types.ts';

/** Monday first, as in Finland. */
export const DAYS: { key: DayKey; short: string; long: string }[] = [
  { key: 'mon', short: 'Mon', long: 'Monday' },
  { key: 'tue', short: 'Tue', long: 'Tuesday' },
  { key: 'wed', short: 'Wed', long: 'Wednesday' },
  { key: 'thu', short: 'Thu', long: 'Thursday' },
  { key: 'fri', short: 'Fri', long: 'Friday' },
  { key: 'sat', short: 'Sat', long: 'Saturday' },
  { key: 'sun', short: 'Sun', long: 'Sunday' },
];

const JS_DAY: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const isDayKey = (v: string): v is DayKey => (JS_DAY as string[]).includes(v);

/** Local weekday of a date. */
export const dayKey = (d: Date): DayKey => JS_DAY[d.getDay()];

const sameLocalDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Does a session belong to this workout? By id; by name for sessions from before workout ids. */
export const sessionIsWorkout = (s: Session, w: Workout) => (s.workoutId ? s.workoutId === w.id : s.workoutName === w.name);

/**
 * The workouts that count for a plan's schedule: those done from this plan, and older ones
 * recorded before plans were noted on workouts. Another plan's workouts don't move this plan on,
 * even when the two plans share workouts (a duplicated plan keeps the workout ids).
 */
export const sessionsForPlan = (plan: Plan, sessions: Session[]): Session[] =>
  sessions.filter((s) => s.planId === undefined || s.planId === plan.id);

/** The plan a workout in progress (or done) came from, among the given plans. */
export function planOfSession(s: Session, plans: Plan[]): Plan | undefined {
  return (
    plans.find((p) => p.id === s.planId) ??
    plans.find((p) => p.workouts.some((w) => sessionIsWorkout(s, w)))
  );
}

export type ScheduleStatus =
  | { kind: 'none' }
  /** Weekday schedule: this workout is on today and not done yet. */
  | { kind: 'today'; workout: Workout }
  /** Rotation: the next workout in line. */
  | { kind: 'next'; workout: Workout }
  /** Weekday schedule: nothing planned today. */
  | { kind: 'rest'; next?: { workout: Workout; day: DayKey } }
  /** Already trained today (a planned workout is done). */
  | { kind: 'done'; workout: Workout; next?: { workout: Workout; day?: DayKey } };

/** The next scheduled weekday after `from` (not including it), up to a week ahead. */
function nextWeekday(plan: Plan, days: Partial<Record<DayKey, string>>, from: Date): { workout: Workout; day: DayKey } | undefined {
  for (let i = 1; i <= 7; i++) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
    const id = days[dayKey(d)];
    const w = id ? plan.workouts.find((x) => x.id === id) : undefined;
    if (w) return { workout: w, day: dayKey(d) };
  }
  return undefined;
}

/**
 * Where you are in a rotation, by replaying finished sessions oldest first. Each session moves
 * you to just after the next slot (from where you are) that it matches, so a rotation that
 * repeats a workout (A, B, A, C) advances correctly, and a skipped or swapped workout re-syncs.
 */
export function rotationPosition(order: Workout[], sessions: Session[]): { position: number; lastIndex: number; last?: Session } {
  const chronological = sessions.filter((s) => s.status === 'done').sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let position = 0;
  let lastIndex = -1;
  let last: Session | undefined;
  for (const s of chronological) {
    for (let k = 0; k < order.length; k++) {
      const idx = (position + k) % order.length;
      if (sessionIsWorkout(s, order[idx])) {
        lastIndex = idx;
        position = idx + 1;
        last = s;
        break;
      }
    }
  }
  return { position: position % order.length, lastIndex, last };
}

/** What the Train tab should suggest right now. */
export function scheduleStatus(plan: Plan, allSessions: Session[], now: Date = new Date()): ScheduleStatus {
  const s = plan.schedule;
  if (!s) return { kind: 'none' };
  const sessions = sessionsForPlan(plan, allSessions);
  const done = sessions.filter((x) => x.status === 'done').sort((a, b) => (a.date < b.date ? 1 : -1));
  const doneToday = (w: Workout) => done.some((x) => sessionIsWorkout(x, w) && sameLocalDay(new Date(x.date), now));

  if (s.type === 'weekdays') {
    const id = s.days[dayKey(now)];
    const today = id ? plan.workouts.find((w) => w.id === id) : undefined;
    const next = nextWeekday(plan, s.days, now);
    if (!today) return next ? { kind: 'rest', next } : { kind: 'rest' };
    if (doneToday(today)) return { kind: 'done', workout: today, next };
    return { kind: 'today', workout: today };
  }

  const order = s.order.map((id) => plan.workouts.find((w) => w.id === id)).filter((w): w is Workout => w !== undefined);
  if (order.length === 0) return { kind: 'none' };
  const { position, lastIndex, last } = rotationPosition(order, done);
  const next = order[position % order.length];
  if (last && sameLocalDay(new Date(last.date), now)) return { kind: 'done', workout: order[lastIndex], next: { workout: next } };
  return { kind: 'next', workout: next };
}

/** Plain-language summary, e.g. "Wed: Strength A · Sat: Strength B" or "Rotation: Day A → Day B". */
export function scheduleSummary(plan: Plan): string {
  const s = plan.schedule;
  if (!s) return 'No schedule: pick any workout.';
  const name = (id: string) => plan.workouts.find((w) => w.id === id)?.name ?? '?';
  if (s.type === 'weekdays') {
    const parts = DAYS.filter((d) => s.days[d.key]).map((d) => `${d.short}: ${name(s.days[d.key] as string)}`);
    return parts.length ? parts.join(' · ') : 'Weekdays: none chosen yet.';
  }
  return s.order.length ? `Rotation: ${s.order.map(name).join(' → ')}` : 'Rotation: no workouts yet.';
}

/** Problems with a schedule, or [] when fine. */
export function scheduleErrors(plan: Plan): string[] {
  const s = plan.schedule;
  if (!s) return [];
  const ids = new Set(plan.workouts.map((w) => w.id));
  if (s.type === 'weekdays') {
    const used = Object.values(s.days).filter((v): v is string => typeof v === 'string');
    if (used.length === 0) return ['Schedule: pick a workout for at least one day, or choose "No schedule".'];
    if (used.some((id) => !ids.has(id))) return ['Schedule: a day points to a workout that no longer exists.'];
    return [];
  }
  if (s.order.length === 0) return ['Schedule: add at least one workout to the rotation, or choose "No schedule".'];
  if (s.order.some((id) => !ids.has(id))) return ['Schedule: the rotation includes a workout that no longer exists.'];
  return [];
}

/** Remove references to a deleted workout. A schedule left empty is dropped. */
export function withoutWorkout(schedule: Schedule | undefined, workoutId: string): Schedule | undefined {
  if (!schedule) return undefined;
  if (schedule.type === 'weekdays') {
    const days = Object.fromEntries(Object.entries(schedule.days).filter(([, id]) => id !== workoutId)) as Partial<Record<DayKey, string>>;
    return Object.keys(days).length ? { type: 'weekdays', days } : undefined;
  }
  const order = schedule.order.filter((id) => id !== workoutId);
  return order.length ? { type: 'rotation', order } : undefined;
}

/** Schedule for JSON files: workouts by name, so people can write it by hand. */
export function scheduleToJson(plan: Plan): Record<string, unknown> | undefined {
  const s = plan.schedule;
  if (!s) return undefined;
  const name = (id: string) => plan.workouts.find((w) => w.id === id)?.name;
  if (s.type === 'weekdays') {
    const days: Record<string, string> = {};
    for (const d of DAYS) {
      const n = s.days[d.key] ? name(s.days[d.key] as string) : undefined;
      if (n) days[d.key] = n;
    }
    return { weekdays: days };
  }
  return { rotation: s.order.map(name).filter((n): n is string => typeof n === 'string') };
}

/**
 * Read a schedule from a JSON file: `{ "weekdays": { "wed": "Strength A" } }` or
 * `{ "rotation": ["Day A", "Day B"] }`. Workouts can be named or given by id.
 */
export function scheduleFromJson(v: unknown, workouts: Workout[]): { schedule?: Schedule; errors: string[] } {
  if (v === undefined || v === null) return { errors: [] };
  if (typeof v !== 'object' || Array.isArray(v)) return { errors: ['Schedule: must be an object with "weekdays" or "rotation".'] };
  const o = v as Record<string, unknown>;
  const find = (ref: unknown): string | undefined => {
    if (typeof ref !== 'string') return undefined;
    const r = ref.trim().toLowerCase();
    return (workouts.find((w) => w.id === ref) ?? workouts.find((w) => w.name.trim().toLowerCase() === r))?.id;
  };
  if (o.weekdays !== undefined) {
    if (typeof o.weekdays !== 'object' || o.weekdays === null || Array.isArray(o.weekdays)) {
      return { errors: ['Schedule: "weekdays" must map days ("mon"…"sun") to workout names.'] };
    }
    const days: Partial<Record<DayKey, string>> = {};
    const errors: string[] = [];
    for (const [k, ref] of Object.entries(o.weekdays as Record<string, unknown>)) {
      const key = k.trim().toLowerCase().slice(0, 3);
      if (!isDayKey(key)) {
        errors.push(`Schedule: "${k}" isn't a day. Use mon, tue, wed, thu, fri, sat or sun.`);
        continue;
      }
      const id = find(ref);
      if (!id) errors.push(`Schedule: ${key} names "${String(ref)}", which isn't a workout in this plan.`);
      else days[key] = id;
    }
    if (errors.length) return { errors };
    return Object.keys(days).length ? { schedule: { type: 'weekdays', days }, errors: [] } : { errors: [] };
  }
  if (o.rotation !== undefined) {
    if (!Array.isArray(o.rotation)) return { errors: ['Schedule: "rotation" must be a list of workout names.'] };
    const order: string[] = [];
    const errors: string[] = [];
    for (const ref of o.rotation) {
      const id = find(ref);
      if (!id) errors.push(`Schedule: the rotation names "${String(ref)}", which isn't a workout in this plan.`);
      else order.push(id);
    }
    if (errors.length) return { errors };
    return order.length ? { schedule: { type: 'rotation', order }, errors: [] } : { errors: [] };
  }
  return { errors: ['Schedule: must have "weekdays" or "rotation".'] };
}
