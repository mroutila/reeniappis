import { describe, expect, it } from 'vitest';
import {
  chosenOption, isEaten, itemLabel, macroLine, mealLogId, mealPlanToJson, normalizeMealPlan, optionMacro, optionMacroLine, parseMealPlan, plannedSlots,
  slotFromKey, sumMacro,
} from './meals.ts';
import { sampleMealPlan } from './sampleMealPlan.ts';
import type { MealLog, MealPlan } from './types.ts';

describe('meal slots', () => {
  it('reads English and Finnish meal names', () => {
    expect(slotFromKey('Breakfast')).toBe('breakfast');
    expect(slotFromKey('välipala')).toBe('snack');
    expect(slotFromKey('valipala')).toBe('snack');
    expect(slotFromKey('Iltapala')).toBe('evening');
    expect(slotFromKey('brunch')).toBe(undefined);
  });
});

describe('parseMealPlan', () => {
  it('parses the sample plan', () => {
    const r = parseMealPlan(sampleMealPlan);
    if (!r.ok) throw new Error(r.errors.join(', '));
    expect(plannedSlots(r.plan)).toEqual(['breakfast', 'snack', 'lunch', 'dinner', 'evening']);
  });

  it('accepts Finnish keys, "name" for foods, and items without macros', () => {
    const r = parseMealPlan({ name: 'Oma', meals: { aamupala: { items: [{ name: 'Puuro', amount: 80, unit: 'g' }] }, lounas: { notes: ' Ruokala ', items: [] } } });
    if (!r.ok) throw new Error(r.errors.join(', '));
    expect(r.plan.meals.breakfast?.options[0].items[0]).toEqual({ name: 'Puuro', amount: 80, unit: 'g' });
    expect(r.plan.meals.lunch).toEqual({ notes: 'Ruokala', options: [{ items: [] }] });
    expect(plannedSlots(r.plan)).toEqual(['breakfast', 'lunch']);
  });

  it('lists problems in plain words', () => {
    const r = parseMealPlan({ meals: { brunch: {}, breakfast: { items: [{ amount: -1 }, { food: 'Egg', kcal: 'lots' }] }, aamupala: { items: [] } } });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toContain('Meal plan: "name" is missing.');
    expect(r.errors.some((e) => e.startsWith('"brunch" isn\'t a meal'))).toBe(true);
    expect(r.errors).toContain('Breakfast, food 1: missing "food" (its name).');
    expect(r.errors).toContain('Breakfast, Egg: "kcal" must be a number of 0 or more.');
    expect(r.errors).toContain('Breakfast appears twice.');
  });

  it('needs at least one meal and valid JSON', () => {
    expect(parseMealPlan({ name: 'X', meals: {} }).ok).toBe(false);
    expect(parseMealPlan('{').ok).toBe(false);
  });

  it('exports in the import format and round-trips', () => {
    const r = parseMealPlan(sampleMealPlan);
    if (!r.ok) throw new Error('expected ok');
    const again = parseMealPlan(mealPlanToJson(r.plan));
    if (!again.ok) throw new Error('expected ok');
    expect(again.plan.meals).toEqual(r.plan.meals);
    const out = JSON.parse(mealPlanToJson(r.plan));
    expect(out.meals.breakfast.options[1].name).toBe('Omelette');
    expect(out.meals.lunch.items[0].food).toBe('Chicken breast');
  });
});

describe('meal alternatives', () => {
  it('reads options, names and all, and labels problems by option', () => {
    const r = parseMealPlan({ name: 'T', meals: { breakfast: { options: [{ name: 'Puuro', items: [{ food: 'Kaura', amount: 80 }] }, { items: [] }] } } });
    if (!r.ok) throw new Error(r.errors.join(', '));
    expect(r.plan.meals.breakfast?.options.map((o) => o.name)).toEqual(['Puuro', undefined]);
    const bad = parseMealPlan({ name: 'T', meals: { breakfast: { items: [], options: [] }, lunch: { options: [{ items: [{ amount: 1 }] }] } } });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.errors).toContain('Breakfast: use either "items" (one choice) or "options" (alternatives), not both.');
    expect(bad.errors).toContain('Lunch, option 1, food 1: missing "food" (its name).');
  });

  it('remembers the option chosen that day, else the last one chosen', () => {
    const meal = { options: [{ items: [] }, { items: [] }, { items: [] }] };
    const log = (date: string, option?: number): MealLog => ({ id: mealLogId(date, 'breakfast'), date, slot: 'breakfast', eaten: true, option });
    expect(chosenOption([], '2026-12-20', 'breakfast', meal)).toBe(0);
    expect(chosenOption([log('2026-12-18', 2), log('2026-12-19', 1)], '2026-12-20', 'breakfast', meal)).toBe(1);
    expect(chosenOption([log('2026-12-19', 1), log('2026-12-20', 2)], '2026-12-20', 'breakfast', meal)).toBe(2);
    expect(chosenOption([log('2026-12-19', 7)], '2026-12-20', 'breakfast', meal)).toBe(0);
  });

  it('turns meal plans saved before alternatives into single options', () => {
    const old = { id: 'm', name: 'Old', importedAt: '', meals: { breakfast: { notes: 'n', items: [{ name: 'Oats' }] } } } as unknown as MealPlan;
    expect(normalizeMealPlan(old).meals.breakfast).toEqual({ notes: 'n', options: [{ items: [{ name: 'Oats' }] }] });
    const current = normalizeMealPlan(old);
    expect(normalizeMealPlan(current)).toEqual(current);
  });
});

describe('meal helpers', () => {
  it('labels foods and sums macros only where given', () => {
    expect(itemLabel({ name: 'Oats', amount: 80, unit: 'g' })).toBe('Oats 80 g');
    expect(itemLabel({ name: 'Coffee' })).toBe('Coffee');
    const items = [{ name: 'A', kcal: 100, protein: 10 }, { name: 'B', kcal: 50.25 }];
    expect(sumMacro(items, 'kcal')).toBe(150.3);
    expect(sumMacro(items, 'fat')).toBe(undefined);
    expect(macroLine(items)).toBe('150.3 kcal · P 10 g');
    expect(macroLine([{ name: 'C' }])).toBe('');
  });

  it('knows which meals were ticked on which day', () => {
    const logs: MealLog[] = [
      { id: mealLogId('2026-12-20', 'breakfast'), date: '2026-12-20', slot: 'breakfast', eaten: true },
      { id: mealLogId('2026-12-20', 'lunch'), date: '2026-12-20', slot: 'lunch', eaten: false },
    ];
    expect(isEaten(logs, '2026-12-20', 'breakfast')).toBe(true);
    expect(isEaten(logs, '2026-12-20', 'lunch')).toBe(false);
    expect(isEaten(logs, '2026-12-21', 'breakfast')).toBe(false);
  });
});

describe('option totals, notes and plan targets', () => {
  it('reads macros and notes given per option, and daily targets', () => {
    const r = parseMealPlan({
      name: 'Coach plan',
      targets: { kcal: 2800, protein: 139, carbs: 393, fat: 70 },
      meals: { breakfast: { options: [{ name: 'Puuro', notes: 'Mikrota 2 min', kcal: 614, protein: 25, carbs: 86, fat: 18, items: [{ food: 'Kaurahiutaleet', amount: 60, unit: 'g' }] }] } },
    });
    if (!r.ok) throw new Error(r.errors.join(', '));
    const o = r.plan.meals.breakfast?.options[0];
    expect(r.plan.targets).toEqual({ kcal: 2800, protein: 139, carbs: 393, fat: 70 });
    expect(o?.notes).toBe('Mikrota 2 min');
    expect(o && optionMacroLine(o)).toBe('614 kcal · P 25 g · C 86 g · F 18 g');
    const again = parseMealPlan(mealPlanToJson(r.plan));
    expect(again.ok && again.plan.meals).toEqual(r.plan.meals);
    expect(again.ok && again.plan.targets).toEqual(r.plan.targets);
  });

  it('prefers the sum of the foods when they have macros', () => {
    expect(optionMacro({ kcal: 999, items: [{ name: 'A', kcal: 100 }, { name: 'B', kcal: 50 }] }, 'kcal')).toBe(150);
    expect(optionMacro({ kcal: 999, items: [{ name: 'A' }] }, 'kcal')).toBe(999);
  });
});
