/** Export a plan's schedule as an iCalendar (.ics) file for phone and desktop calendars. */
import { rangeLabel } from './kind.ts';
import { DAYS, dayKey } from './schedule.ts';
import type { DayKey, Plan, Workout } from './types.ts';

export interface CalendarOptions {
  /** First day events may fall on (local date). */
  start: Date;
  /** How many weeks of workouts to add. */
  weeks: number;
  /** Start time and length; omit for all-day events. */
  time?: { hour: number; minute: number; minutes: number };
  /** Rotation only: the weekdays you train on. */
  days?: DayKey[];
  /** Rotation only: the workout to begin with (the next one due). Defaults to the first. */
  startWorkoutId?: string;
  /** Link back to the app in each event. */
  appUrl?: string;
  /** For DTSTAMP; injectable for tests. */
  now?: Date;
}

export type CalendarResult = { ok: true; ics: string; events: number } | { ok: false; error: string };

const ICS_DAY: Record<DayKey, string> = { mon: 'MO', tue: 'TU', wed: 'WE', thu: 'TH', fri: 'FR', sat: 'SA', sun: 'SU' };
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const ymd = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const utcStamp = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;

/** Escape text values (RFC 5545 §3.3.11). */
export function icsText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold lines longer than 75 octets, never splitting a multi-byte character (RFC 5545 §3.1). */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > limit) {
      parts.push(cur);
      cur = '';
      bytes = 0;
      limit = 74; // continuation lines start with a space
    }
    cur += ch;
    bytes += b;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

/** The event description: exercises with sets × reps, notes, and a link to the app. */
export function workoutDescription(w: Workout, appUrl?: string): string {
  const lines = w.exercises.map((x) => `${x.name}: ${x.sets} × ${rangeLabel(x)}${x.notes ? ` (${x.notes})` : ''}`);
  if (w.notes) lines.push('', w.notes);
  if (appUrl) lines.push('', `Log it in Reeniäppi: ${appUrl}`);
  return lines.join('\n');
}

/** First date on or after `from` that falls on `day`. */
function firstOn(from: Date, day: DayKey): Date {
  for (let i = 0; i < 7; i++) {
    const d = addDays(from, i);
    if (dayKey(d) === day) return d;
  }
  return from;
}

function eventTimes(date: Date, time: CalendarOptions['time']): string[] {
  if (!time) return [`DTSTART;VALUE=DATE:${ymd(date)}`, `DTEND;VALUE=DATE:${ymd(addDays(date, 1))}`];
  // Floating local time: the event shows at this clock time wherever the calendar is.
  return [`DTSTART:${ymd(date)}T${pad(time.hour)}${pad(time.minute)}00`, `DURATION:PT${Math.max(1, Math.round(time.minutes))}M`];
}

export function planToIcs(plan: Plan, opts: CalendarOptions): CalendarResult {
  return plansToIcs([{ plan, days: opts.days, startWorkoutId: opts.startWorkoutId }], opts, plan.name);
}

/** One plan in a calendar file, with its rotation settings. */
export interface CalendarPlan {
  plan: Plan;
  /** Rotation only: the weekdays you train on. */
  days?: DayKey[];
  /** Rotation only: the workout to begin with. */
  startWorkoutId?: string;
}

/**
 * Several plans in one calendar file (e.g. all active plans). With more than one plan, each event
 * is titled with its plan's name ("Strength: Day A"), and problems name the plan.
 */
export function plansToIcs(items: CalendarPlan[], opts: Omit<CalendarOptions, 'days' | 'startWorkoutId'>, calendarName: string): CalendarResult {
  if (items.length === 0) return { ok: false, error: 'There is no plan to export.' };
  const weeks = Math.max(1, Math.min(52, Math.round(opts.weeks)));
  const stamp = utcStamp(opts.now ?? new Date());
  const start = new Date(opts.start.getFullYear(), opts.start.getMonth(), opts.start.getDate());
  const several = items.length > 1;
  const events: string[][] = [];

  for (const { plan, days: pickedDays, startWorkoutId } of items) {
    const s = plan.schedule;
    const fail = (error: string): CalendarResult => ({ ok: false, error: several ? `${plan.name}: ${error}` : error });
    if (!s) return fail('This plan has no schedule. Add weekdays or a rotation in the plan editor first.');
    const event = (uid: string, date: Date, w: Workout, extra: string[] = []) => [
      'BEGIN:VEVENT',
      `UID:${uid}@reeniappi`,
      `DTSTAMP:${stamp}`,
      ...eventTimes(date, opts.time),
      ...extra,
      `SUMMARY:${icsText(several ? `${plan.name}: ${w.name}` : w.name)}`,
      `DESCRIPTION:${icsText(workoutDescription(w, opts.appUrl))}`,
      ...(opts.appUrl ? [`URL:${opts.appUrl}`] : []),
      'CATEGORIES:TRAINING',
      'END:VEVENT',
    ];
    const before = events.length;

    if (s.type === 'weekdays') {
      for (const d of DAYS) {
        const w = s.days[d.key] ? plan.workouts.find((x) => x.id === s.days[d.key]) : undefined;
        if (!w) continue;
        // One repeating event per training day, so the calendar stays tidy and editable as a series.
        events.push(event(`${plan.id}-${w.id}-${d.key}`, firstOn(start, d.key), w, [`RRULE:FREQ=WEEKLY;BYDAY=${ICS_DAY[d.key]};COUNT=${weeks}`]));
      }
      if (events.length === before) return fail('The schedule has no workout days yet.');
    } else {
      const order = s.order.map((id) => plan.workouts.find((w) => w.id === id)).filter((w): w is Workout => w !== undefined);
      if (order.length === 0) return fail('The rotation has no workouts yet.');
      const days = new Set(pickedDays ?? []);
      if (days.size === 0) return fail('Pick the days you train on.');
      let i = Math.max(0, order.findIndex((w) => w.id === startWorkoutId));
      for (let n = 0; n < weeks * 7; n++) {
        const date = addDays(start, n);
        if (!days.has(dayKey(date))) continue;
        const w = order[i % order.length];
        events.push(event(`${plan.id}-${ymd(date)}`, date, w));
        i++;
      }
    }
  }

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Reeniappi//Workout plan//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(calendarName)}`,
    ...events.flat(),
    'END:VCALENDAR',
  ];
  return { ok: true, ics: lines.map(foldLine).join('\r\n') + '\r\n', events: events.length };
}
