import { describe, expect, it } from 'vitest';
import { epley, exerciseNames, exerciseSeries, measuresFor, niceTicks, toDateInput, withDateInput } from './history.ts';
import type { Plan, Session, SetLog } from './types.ts';

const set = (weight: number, reps: number | null, done = true): SetLog => ({ weight, reps, done });
const sess = (id: string, date: string, entries: Session['entries'], status: Session['status'] = 'done'): Session => ({
  id, date, workoutName: 'Day A', status, entries,
});

const sessions: Session[] = [
  sess('b', '2026-12-03T10:00:00Z', [{ exercise: 'Bench press', sets: [set(62.5, 8), set(62.5, 7), set(50, 12, false)] }]),
  sess('a', '2026-12-01T10:00:00Z', [
    { exercise: 'Bench press', sets: [set(60, 10), set(60, 9)] },
    { exercise: 'Pull-ups', sets: [set(0, 6), set(0, 5)] },
  ]),
  sess('d', '2026-12-05T10:00:00Z', [{ exercise: 'Bench press', sets: [set(65, 8)] }], 'draft'),
  sess('c', '2026-12-04T10:00:00Z', [{ exercise: 'Bench press', sets: [set(70, null, false)] }]),
];

describe('exerciseSeries', () => {
  it('orders oldest first and skips drafts and sessions without completed sets', () => {
    const s = exerciseSeries('Bench press', sessions);
    expect(s.map((p) => p.sessionId)).toEqual(['a', 'b']);
  });

  it('computes top weight, volume, reps and the weight-up flag', () => {
    const [a, b] = exerciseSeries('Bench press', sessions);
    expect(a.topWeight).toBe(60);
    expect(a.volume).toBe(1140);
    expect(a.totalReps).toBe(19);
    expect(a.increased).toBe(false);
    expect(b.topWeight).toBe(62.5);
    expect(b.volume).toBe(937.5);
    expect(b.increased).toBe(true);
  });

  it('uses the best Epley estimate across sets', () => {
    const [a] = exerciseSeries('Bench press', sessions);
    expect(a.e1rm).toBe(80);
    expect(epley(100, 0)).toBe(100);
  });
});

describe('measuresFor', () => {
  it('offers only total reps for bodyweight exercises', () => {
    expect(measuresFor(exerciseSeries('Pull-ups', sessions))).toEqual(['reps']);
    expect(measuresFor(exerciseSeries('Bench press', sessions))).toEqual(['top', 'e1rm', 'volume']);
  });
});

describe('exerciseNames', () => {
  it('lists logged exercises in plan order, then the rest A–Z', () => {
    const plan: Plan = {
      id: 'p', name: 'P', unit: 'kg', importedAt: '2026-12-01T00:00:00Z',
      workouts: [{ name: 'Day A', exercises: [
        { name: 'Pull-ups', sets: 3, repMin: 5, repMax: 8, increment: 0, start: 0 },
        { name: 'Squat', sets: 3, repMin: 5, repMax: 8, increment: 2.5, start: 60 },
      ] }],
    };
    expect(exerciseNames(sessions, plan)).toEqual(['Pull-ups', 'Bench press']);
    expect(exerciseNames(sessions, null)).toEqual(['Bench press', 'Pull-ups']);
  });
});

describe('niceTicks', () => {
  it('picks round steps covering the range', () => {
    expect(niceTicks(60, 72.5)).toEqual([60, 65, 70, 75]);
    expect(niceTicks(0, 1000)).toEqual([0, 250, 500, 750, 1000]);
  });
  it('handles a single value and never goes below zero for positive data', () => {
    const t = niceTicks(0, 0);
    expect(t[0]).toBe(0);
    expect(niceTicks(40, 40).length > 1).toBe(true);
  });
});

describe('date helpers', () => {
  it('moves a session to another day and keeps the time', () => {
    const iso = '2026-12-03T10:15:00.000Z';
    const moved = withDateInput(iso, '2026-12-01');
    expect(moved === null).toBe(false);
    expect(toDateInput(moved as string)).toBe('2026-12-01');
    expect(new Date(moved as string).getHours()).toBe(new Date(iso).getHours());
    expect(withDateInput(iso, 'nope')).toBeNull();
  });
});
