import { describe, expect, it } from 'vitest';
import { foldLine, icsText, plansToIcs, planToIcs, workoutDescription } from './calendar.ts';
import type { Plan } from './types.ts';

const plan: Plan = {
  id: 'p', name: 'Marathon prep, strength', unit: 'kg', importedAt: '2026-12-01T00:00:00.000Z',
  workouts: [
    { id: 'a', name: 'Strength A', notes: 'Keep 2–3 reps in reserve', exercises: [
      { id: 'g', name: 'Goblet squat', kind: 'weight', sets: 3, repMin: 8, repMax: 10, increment: 2, start: 12 },
      { id: 'pl', name: 'Plank', kind: 'time', sets: 3, repMin: 30, repMax: 45, increment: 0, start: 0, notes: 'Brace' },
    ] },
    { id: 'b', name: 'Strength B', exercises: [{ id: 'r', name: 'Row', kind: 'weight', sets: 3, repMin: 10, repMax: 12, increment: 2, start: 10 }] },
  ],
};
const now = new Date(Date.UTC(2026, 11, 5, 12, 0, 0));
const sat = new Date(2026, 11, 5); // Saturday 5 Dec 2026
const unfold = (ics: string) => ics.replace(/\r\n /g, '');

describe('ics helpers', () => {
  it('escapes text and folds long lines without breaking characters', () => {
    expect(icsText('a, b; c\\d\ne')).toBe('a\\, b\\; c\\\\d\\ne');
    const long = `DESCRIPTION:${'ä'.repeat(60)}`;
    const folded = foldLine(long);
    expect(folded.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe(long);
  });

  it('describes a workout with sets, reps, notes and a link', () => {
    expect(workoutDescription(plan.workouts[0], 'https://example.org/app/')).toBe(
      'Goblet squat: 3 × 8–10\nPlank: 3 × 30–45 s (Brace)\n\nKeep 2–3 reps in reserve\n\nLog it in Reeniäppi: https://example.org/app/',
    );
  });
});

describe('planToIcs', () => {
  it('needs a schedule', () => {
    const r = planToIcs(plan, { start: sat, weeks: 4, now });
    expect(r.ok).toBe(false);
  });

  it('makes one repeating all-day event per weekday', () => {
    const r = planToIcs({ ...plan, schedule: { type: 'weekdays', days: { wed: 'a', sat: 'b' } } }, { start: sat, weeks: 8, now });
    if (!r.ok) throw new Error(r.error);
    const ics = unfold(r.ics);
    expect(r.events).toBe(2);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261209\r\nDTEND;VALUE=DATE:20261210\r\nRRULE:FREQ=WEEKLY;BYDAY=WE;COUNT=8');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261205');
    expect(ics).toContain('SUMMARY:Strength A');
    expect(ics).toContain('X-WR-CALNAME:Marathon prep\\, strength');
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('uses a start time and length when given', () => {
    const r = planToIcs(
      { ...plan, schedule: { type: 'weekdays', days: { sat: 'b' } } },
      { start: sat, weeks: 1, time: { hour: 18, minute: 30, minutes: 60 }, now },
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.ics).toContain('DTSTART:20261205T183000\r\nDURATION:PT60M');
  });

  it('fills chosen training days with the rotation in order, from the next workout', () => {
    const rot: Plan = { ...plan, schedule: { type: 'rotation', order: ['a', 'b'] } };
    const r = planToIcs(rot, { start: sat, weeks: 1, days: ['mon', 'wed', 'fri'], startWorkoutId: 'b', now });
    if (!r.ok) throw new Error(r.error);
    const summaries = [...r.ics.matchAll(/SUMMARY:(.*)\r\n/g)].map((m) => m[1]);
    const dates = [...r.ics.matchAll(/DTSTART;VALUE=DATE:(\d+)/g)].map((m) => m[1]);
    expect(dates).toEqual(['20261207', '20261209', '20261211']);
    expect(summaries).toEqual(['Strength B', 'Strength A', 'Strength B']);
    expect(planToIcs(rot, { start: sat, weeks: 1, days: [], now }).ok).toBe(false);
  });
});

describe('plansToIcs', () => {
  const run: Plan = {
    id: 'run', name: 'Running', unit: 'kg', importedAt: '2026-12-02T00:00:00.000Z',
    workouts: [{ id: 'l', name: 'Long run', exercises: [] }],
    schedule: { type: 'weekdays', days: { sun: 'l' } },
  };
  const strength: Plan = { ...plan, schedule: { type: 'rotation', order: ['a', 'b'] } };

  it('puts every active plan in one file, each event titled with its plan', () => {
    const r = plansToIcs([{ plan: strength, days: ['mon', 'thu'], startWorkoutId: 'b' }, { plan: run }], { start: sat, weeks: 1, now }, 'Reeniäppi');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ics = unfold(r.ics);
    expect(ics).toContain('X-WR-CALNAME:Reeniäppi');
    expect(ics).toContain('SUMMARY:Marathon prep\\, strength: Strength B');
    expect(ics).toContain('SUMMARY:Running: Long run');
    expect(r.events).toBe(3);
  });

  it('names the plan that needs fixing', () => {
    const r = plansToIcs([{ plan: run }, { plan: strength }], { start: sat, weeks: 1, now }, 'Both');
    expect(r).toEqual({ ok: false, error: 'Marathon prep, strength: Pick the days you train on.' });
  });
});
