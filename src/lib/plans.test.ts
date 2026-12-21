import { describe, expect, it } from 'vitest';
import { activeAfterDelete, activePlan, activePlans, duplicatePlan, migrateSettings, sortPlans, storedActiveIds, withActivePlan, withoutActivePlan } from './plans.ts';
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
    expect(activePlan([dec, jan], ['dec'])?.id).toBe('dec');
    expect(activePlan([dec, jan], [])?.id).toBe('jan');
    expect(activePlan([dec, jan], ['gone'])?.id).toBe('jan');
    expect(activePlan([], [])).toBe(null);
  });

  it('lists the active plan first', () => {
    expect(sortPlans([jan, dec], ['dec']).map((p) => p.id)).toEqual(['dec', 'jan']);
    expect(sortPlans([dec, mk('feb', '2027-02-01T00:00:00.000Z'), jan], ['dec', 'jan']).map((p) => p.id)).toEqual(['jan', 'dec', 'feb']);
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
    expect(activeAfterDelete([dec, jan], 'jan', ['dec'])).toEqual(['dec']);
    expect(activeAfterDelete([dec, jan], 'dec', ['dec'])).toEqual(['jan']);
    expect(activeAfterDelete([dec], 'dec', ['dec'])).toEqual([]);
    const feb = mk('feb', '2027-02-01T00:00:00.000Z');
    expect(activeAfterDelete([dec, jan, feb], 'jan', ['dec', 'jan'])).toEqual(['dec']);
  });

  it('keeps up to two active plans, newest first, and migrates the single active plan', () => {
    const feb = mk('feb', '2027-02-01T00:00:00.000Z');
    expect(activePlans([dec, jan, feb], ['dec', 'feb']).map((p) => p.id)).toEqual(['feb', 'dec']);
    expect(activePlans([dec, jan, feb], ['dec', 'jan', 'feb'])).toHaveLength(2);
    expect(activePlans([dec, jan], ['gone']).map((p) => p.id)).toEqual(['jan']);
    const old = { id: 'settings' as const, unit: 'kg' as const, progressionMode: 'any' as const, activePlanId: 'dec' };
    expect(storedActiveIds(old)).toEqual(['dec']);
    const m = migrateSettings(old);
    expect(m.activePlanIds).toEqual(['dec']);
    expect('activePlanId' in m).toBe(false);
    expect(migrateSettings(m)).toBe(m);
  });

  it('adds, replaces and removes active plans, keeping at least one', () => {
    const feb = mk('feb', '2027-02-01T00:00:00.000Z');
    const all = [dec, jan, feb];
    expect(withActivePlan(all, ['dec'], 'feb')).toEqual(['feb', 'dec']);
    expect(withActivePlan(all, ['dec', 'feb'], 'jan')).toEqual(['feb', 'dec']);
    expect(withActivePlan(all, ['dec', 'feb'], 'jan', 'dec')).toEqual(['feb', 'jan']);
    expect(withActivePlan(all, ['dec'], 'dec')).toEqual(['dec']);
    expect(withoutActivePlan(all, ['dec', 'feb'], 'feb')).toEqual(['dec']);
    expect(withoutActivePlan(all, ['dec'], 'dec')).toEqual(['dec']);
  });
});
