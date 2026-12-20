import { describe, expect, it } from 'vitest';
import {
  activeMealAfterDelete, addFood, addOption, checkMealPlan, duplicateMealPlan, moveFood, moveOption, newMealPlan,
  removeOption, setMealEnabled, setTarget, updateFood, updateOption,
} from './mealPlanEdit.ts';
import type { MealPlan } from './types.ts';

const base = (): MealPlan => ({
  id: 'm', name: 'Meals', importedAt: '2026-12-20T00:00:00.000Z',
  meals: { breakfast: { options: [{ name: 'Puuro', items: [{ name: 'Oats', amount: 60, unit: 'g', kcal: 230 }] }] } },
});

describe('meal plan editing', () => {
  it('turns meals on and off and keeps at least one option', () => {
    let p = setMealEnabled(base(), 'lunch', true);
    expect(p.meals.lunch).toEqual({ options: [{ items: [] }] });
    p = setMealEnabled(p, 'lunch', false);
    expect('lunch' in p.meals).toBe(false);
    expect(removeOption(base(), 'breakfast', 0).meals.breakfast?.options).toHaveLength(1);
  });

  it('adds, moves and updates options and foods without touching the original', () => {
    const b = base();
    let p = addOption(b, 'breakfast');
    p = updateOption(p, 'breakfast', 1, { name: 'Munakas', kcal: 400 });
    p = moveOption(p, 'breakfast', 1, -1);
    expect(p.meals.breakfast?.options.map((o) => o.name)).toEqual(['Munakas', 'Puuro']);
    p = addFood(p, 'breakfast', 1);
    p = updateFood(p, 'breakfast', 1, 1, { name: 'Milk', amount: 200, unit: 'ml' });
    p = moveFood(p, 'breakfast', 1, 1, -1);
    expect(p.meals.breakfast?.options[1].items.map((i) => i.name)).toEqual(['Milk', 'Oats']);
    p = updateFood(p, 'breakfast', 1, 1, { kcal: undefined });
    expect('kcal' in (p.meals.breakfast?.options[1].items[1] ?? {})).toBe(false);
    expect(b.meals.breakfast?.options).toHaveLength(1);
  });

  it('sets and clears daily targets', () => {
    let p = setTarget(base(), 'kcal', 2800);
    expect(p.targets).toEqual({ kcal: 2800 });
    p = setTarget(p, 'kcal', undefined);
    expect('targets' in p).toBe(false);
  });

  it('checks with the importer rules and keeps the id', () => {
    const ok = checkMealPlan(addOption(base(), 'breakfast'));
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.plan.id).toBe('m');
      expect(ok.plan.meals.breakfast?.options[1]).toEqual({ items: [] });
    }
    const bad = checkMealPlan(addFood(base(), 'breakfast', 0));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors).toContain('Breakfast, Puuro, food 2: missing "food" (its name).');
    expect(checkMealPlan({ ...newMealPlan(), name: ' ' }).ok).toBe(false);
  });

  it('duplicates as a separate plan, and picks a new active plan after deleting the active one', () => {
    const c = duplicateMealPlan(base(), new Date('2026-12-21T00:00:00.000Z'));
    expect(c.id === 'm').toBe(false);
    expect(c.name).toBe('Meals (copy)');
    expect(activeMealAfterDelete([base(), c], c.id, 'm')).toBe('m');
    expect(activeMealAfterDelete([base(), c], 'm', 'm')).toBe(c.id);
    expect(activeMealAfterDelete([base()], 'm', 'm')).toBe(undefined);
  });
});
