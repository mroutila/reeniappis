import { describe, expect, it } from 'vitest';
import { activeAfterDelete, activePlan, duplicatePlan, sortPlans } from './plans.ts';
import type { Plan } from './types.ts';

const mk = (id: string, importedAt: string): Plan => ({
  id, name: id, unit: 'kg', importedAt,
  workouts: [{ id: 'wa', name: 'Day A', exercises: [{ id: 'bench', name: 'Bench', kind: 'weight', sets: 3, repMin: 8, repMax: 10, increment: 2.5, start: 40 }] }],
  schedule: { type: 'rotation', order: ['wa'] },
});
const dec = mk('dec', '2026-12-01T00:00:00.000Z');
const jan = mk('jan', '2027-01-01T00:00:00.000Z');

describe('plans', () => {
  it('uses the chosen plan, else the newest', () => {
    expect(activePlan([dec, jan], 'dec')?.id).toBe('dec');
    expect(activePlan([dec, jan], undefined)?.id).toBe('jan');
    expect(activePlan([dec, jan], 'gone')?.id).toBe('jan');
    expect(activePlan([], undefined)).toBe(null);
  });

  it('lists the active plan first', () => {
    expect(sortPlans([jan, dec], 'dec').map((p) => p.id)).toEqual(['dec', 'jan']);
  });

  it('duplicates with a new plan id but the same exercises and workouts', () => {
    const c = duplicatePlan(dec, new Date('2026-12-20T00:00:00.000Z'));
    expect(c.id === dec.id).toBe(false);
    expect(c.name).toBe('dec (copy)');
    expect(c.workouts[0].exercises[0].id).toBe('bench');
    expect(c.schedule).toEqual(dec.schedule);
    c.workouts[0].name = 'Changed';
    expect(dec.workouts[0].name).toBe('Day A');
  });

  it('picks a new active plan only when the active one is deleted', () => {
    expect(activeAfterDelete([dec, jan], 'jan', 'dec')).toBe('dec');
    expect(activeAfterDelete([dec, jan], 'dec', 'dec')).toBe('jan');
    expect(activeAfterDelete([dec], 'dec', 'dec')).toBe(undefined);
  });
});
