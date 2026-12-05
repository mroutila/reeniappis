import { describe, expect, it } from 'vitest';
import { epley, exerciseList, exerciseSeries, measureMeta, measuresFor, niceTicks, toDateInput, withDateInput } from './history.ts';
import type { Plan, Session, SetLog } from './types.ts';

const set = (weight: number, reps: number | null, done = true): SetLog => ({ weight, reps, done });
const sess = (id: string, date: string, entries: Session['entries'], status: Session['status'] = 'done'): Session => ({
  id, date, workoutName: 'Day A', status, entries,
});

const benchRef = { id: 'bench', name: 'Bench press' };
const pullRef = { id: 'pull', name: 'Pull-ups' };

const sessions: Session[] = [
  sess('b', '2026-12-03T10:00:00Z', [{ exerciseId: 'bench', exercise: 'Bench press', sets: [set(62.5, 8), set(62.5, 7), set(50, 12, false)] }]),
  sess('a', '2026-12-01T10:00:00Z', [
    { exerciseId: 'bench', exercise: 'Bench press', sets: [set(60, 10), set(60, 9)] },
    { exerciseId: 'pull', exercise: 'Pull-ups', sets: [set(0, 6), set(0, 5)] },
  ]),
  sess('d', '2026-12-05T10:00:00Z', [{ exerciseId: 'bench', exercise: 'Bench press', sets: [set(65, 8)] }], 'draft'),
  sess('c', '2026-12-04T10:00:00Z', [{ exerciseId: 'bench', exercise: 'Bench press', sets: [set(70, null, false)] }]),
];

describe('exerciseSeries', () => {
  it('orders oldest first and skips drafts and sessions without completed sets', () => {
    const s = exerciseSeries(benchRef, sessions);
    expect(s.map((p) => p.sessionId)).toEqual(['a', 'b']);
  });

  it('computes top weight, volume, reps and the weight-up flag', () => {
    const [a, b] = exerciseSeries(benchRef, sessions);
    expect(a.topWeight).toBe(60);
    expect(a.volume).toBe(1140);
    expect(a.totalReps).toBe(19);
    expect(a.increased).toBe(false);
    expect(b.topWeight).toBe(62.5);
    expect(b.volume).toBe(937.5);
    expect(b.increased).toBe(true);
  });

  it('uses the best Epley estimate across sets', () => {
    const [a] = exerciseSeries(benchRef, sessions);
    expect(a.e1rm).toBe(80);
    expect(epley(100, 0)).toBe(100);
  });
});

describe('measuresFor', () => {
  it('offers only total reps for bodyweight exercises', () => {
    expect(measuresFor(exerciseSeries(pullRef, sessions))).toEqual(['best', 'reps']);
    expect(measuresFor(exerciseSeries(benchRef, sessions))).toEqual(['top', 'e1rm', 'volume']);
  });
});

describe('measures by type', () => {
  it('gives timed exercises hold-time charts with seconds wording', () => {
    expect(measuresFor([], 'time')).toEqual(['best', 'reps']);
    expect(measureMeta('best', 'time').label).toBe('Longest hold (seconds)');
    expect(measureMeta('best', 'bodyweight').label).toBe('Best set (reps)');
  });
});

describe('exerciseList', () => {
  it('lists logged exercises in plan order with plan names, then the rest A–Z', () => {
    const plan: Plan = {
      id: 'p', name: 'P', unit: 'kg', importedAt: '2026-12-01T00:00:00Z',
      workouts: [{ id: 'wa', name: 'Day A', exercises: [
        { id: 'pull', name: 'Chin-ups', kind: 'bodyweight', sets: 3, repMin: 5, repMax: 8, increment: 0, start: 0 },
        { id: 'squat', name: 'Squat', kind: 'weight', sets: 3, repMin: 5, repMax: 8, increment: 2.5, start: 60 },
      ] }],
    };
    expect(exerciseList(sessions, plan)).toEqual([{ id: 'pull', name: 'Chin-ups' }, { id: 'bench', name: 'Bench press' }]);
    expect(exerciseList(sessions, null).map((x) => x.name)).toEqual(['Bench press', 'Pull-ups']);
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
