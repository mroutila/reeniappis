import { describe, expect, it } from 'vitest';
import { type LegacyPlan, migrateData } from './migrate.ts';
import type { Override, Session } from './types.ts';

const legacyPlan: LegacyPlan = {
  id: 'p1', name: 'Old', unit: 'kg', importedAt: '2026-12-01T00:00:00.000Z',
  workouts: [
    { name: 'Day A', exercises: [
      { name: 'Bench press', sets: 3, repMin: 8, repMax: 10, increment: 2.5, start: 40 },
      { name: 'Leg press', sets: 3, repMin: 10, repMax: 12, increment: 5, start: 80 },
    ] },
    { name: 'Day B', exercises: [{ name: 'Leg press', sets: 3, repMin: 10, repMax: 12, increment: 5, start: 80 }] },
  ],
};
const sessions: Session[] = [{
  id: 's1', date: '2026-12-02T10:00:00.000Z', workoutName: 'Day A', status: 'done',
  entries: [
    { exercise: 'Bench press', sets: [{ weight: 40, reps: 10, done: true }] },
    { exercise: 'Dips', sets: [{ weight: 0, reps: 8, done: true }] },
  ],
}];
const overrides: Override[] = [{ exercise: 'Bench press', weight: 35, setAt: '2026-12-03T00:00:00.000Z' }];

describe('migrateData', () => {
  const m = migrateData({ plans: [legacyPlan], sessions, overrides });
  const [a, b] = m.plans[0].workouts;

  it('gives every workout and exercise an id', () => {
    expect(typeof a.id).toBe('string');
    expect(a.exercises.every((x) => typeof x.id === 'string' && x.id.length > 0)).toBe(true);
  });

  it('shares one id for the same exercise in two workouts', () => {
    expect(a.exercises[1].id).toBe(b.exercises[0].id);
    expect(a.exercises[0].id === a.exercises[1].id).toBe(false);
  });

  it('links sessions and overrides to the plan ids', () => {
    expect(m.sessions[0].entries[0].exerciseId).toBe(a.exercises[0].id);
    expect(m.overrides[0].exercise).toBe(a.exercises[0].id);
  });

  it('gives exercises only in history their own id', () => {
    const dips = m.sessions[0].entries[1].exerciseId;
    expect(typeof dips).toBe('string');
    expect([a.exercises[0].id, a.exercises[1].id].includes(dips as string)).toBe(false);
  });

  it('gives older exercises a type', () => {
    expect(a.exercises.map((x) => x.kind)).toEqual(['weight', 'weight']);
  });

  it('replaces an unknown exercise type from a hand-edited backup', () => {
    const bad = { ...legacyPlan, workouts: [{ name: 'Day A', exercises: [{ name: 'Plank (seconds)', kind: 'foo', sets: 3, repMin: 30, repMax: 45, increment: 0, start: 0 }] }] };
    expect(migrateData({ plans: [bad], sessions: [], overrides: [] }).plans[0].workouts[0].exercises[0].kind).toBe('time');
  });

  it('changes nothing when run again', () => {
    expect(migrateData(m)).toEqual(m);
  });
});
