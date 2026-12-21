import { describe, expect, it } from 'vitest';
import { addSet, applyWeightToOpenSets, finishedDate, startSession } from './session.ts';
import type { Session, Workout } from './types.ts';

const workout: Workout = {
  id: 'wa',
  name: 'Day A',
  exercises: [{ id: 'bench', name: 'Bench press', kind: 'weight', sets: 3, repMin: 8, repMax: 10, increment: 2.5, start: 40 }],
};

const history: Session[] = [{
  id: 'h1',
  date: '2026-12-01T10:00:00Z',
  workoutName: 'Day A',
  status: 'done',
  entries: [{ exercise: 'Bench press', sets: [{ weight: 60, reps: 10, done: true }] }],
}];

describe('session helpers', () => {
  it('pre-fills every set at the suggested weight', () => {
    const s = startSession(workout, history, [], 'any', 'kg', new Date('2026-12-03T10:00:00Z'));
    expect(s.status).toBe('draft');
    expect('planId' in s).toBe(false);
    expect(startSession(workout, history, [], 'any', 'kg', new Date(), 'p1').planId).toBe('p1');
    expect(s.entries[0].exerciseId).toBe('bench');
    expect(s.entries[0].sets).toEqual([
      { weight: 62.5, reps: null, done: false },
      { weight: 62.5, reps: null, done: false },
      { weight: 62.5, reps: null, done: false },
    ]);
  });

  it('override weight changes only sets not yet done', () => {
    const s = startSession(workout, history, [], 'any', 'kg');
    s.entries[0].sets[0] = { weight: 62.5, reps: 9, done: true };
    const t = applyWeightToOpenSets(s, 0, 60);
    expect(t.entries[0].sets.map((x) => x.weight)).toEqual([62.5, 60, 60]);
  });

  it('adds a set copying the last weight', () => {
    const s = addSet(startSession(workout, history, [], 'any', 'kg'), 0);
    expect(s.entries[0].sets).toHaveLength(4);
    expect(s.entries[0].sets[3].weight).toBe(62.5);
  });
});

describe('finishedDate', () => {
  it('uses the finish time normally, the start time when left open for hours', () => {
    const start = '2026-12-05T17:00:00.000Z';
    expect(finishedDate(start, new Date('2026-12-05T18:10:00.000Z'))).toBe('2026-12-05T18:10:00.000Z');
    expect(finishedDate(start, new Date('2026-12-06T07:30:00.000Z'))).toBe(start);
  });

  it('records the unit on new sessions', () => {
    expect(startSession(workout, [], [], 'any', 'lb').unit).toBe('lb');
  });
});
