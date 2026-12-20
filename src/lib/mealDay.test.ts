import { describe, expect, it } from 'vitest';
import { dailyMatch, dayItems, dayTotals, loggedDays, matchMeasures, matchSummary, eatenMacro, hasChanges, resetDay, scaleItem, withAmount, withExtras } from './mealDay.ts';
import type { MealLog, MealOption, MealPlan } from './types.ts';

const porridge: MealOption = {
  name: 'Puuro',
  items: [
    { name: 'Oats', amount: 60, unit: 'g', kcal: 220, protein: 8 },
    { name: 'Milk', amount: 200, unit: 'ml', kcal: 100, protein: 7 },
  ],
};
const coach: MealOption = { name: 'Kanariisi', kcal: 600, protein: 32, items: [{ name: 'Kana', amount: 100, unit: 'g' }] };
const plan: MealPlan = {
  id: 'm', name: 'Meals', importedAt: '2026-12-01T00:00:00.000Z',
  meals: { breakfast: { options: [porridge] }, lunch: { options: [coach] } },
};
const log = (slot: 'breakfast' | 'lunch', extra: Partial<MealLog> = {}): MealLog => ({ id: `2026-12-20:${slot}`, date: '2026-12-20', slot, eaten: true, ...extra });

describe('meal day', () => {
  it('scales a food and its macros with the amount', () => {
    expect(scaleItem(porridge.items[0], 90)).toEqual({ name: 'Oats', amount: 90, unit: 'g', kcal: 330, protein: 12 });
    expect(scaleItem({ name: 'Salt' }, 2)).toEqual({ name: 'Salt', amount: 2 });
  });

  it('applies today’s changes and extras', () => {
    const l = log('breakfast', { changes: { '0': 90 }, extras: [{ name: 'Banana', kcal: 100 }] });
    const items = dayItems(porridge, l);
    expect(items.map((d) => [d.item.name, d.item.amount, d.plannedAmount, d.extra])).toEqual([
      ['Oats', 90, 60, false], ['Milk', 200, undefined, false], ['Banana', undefined, undefined, true],
    ]);
    expect(eatenMacro(porridge, l, 'kcal')).toBe(530);
    expect(eatenMacro(porridge, l, 'protein')).toBe(19);
    expect(hasChanges(l)).toBe(true);
    expect(hasChanges(resetDay(l))).toBe(false);
  });

  it('uses the option total when the foods have no macros, plus extras', () => {
    expect(eatenMacro(coach, log('lunch', { changes: { '0': 150 } }), 'kcal')).toBe(600);
    expect(eatenMacro(coach, log('lunch', { extras: [{ name: 'Oil', kcal: 90 }] }), 'kcal')).toBe(690);
    expect(eatenMacro(coach, undefined, 'fat')).toBe(undefined);
  });

  it('totals the day against the meals, counting only meals ticked eaten', () => {
    const t = dayTotals(plan, [log('breakfast', { changes: { '0': 90 } }), log('lunch', { eaten: false })], '2026-12-20');
    expect(t.plannedFrom).toBe('meals');
    expect(t.mealsEaten).toBe(1);
    expect(t.mealsPlanned).toBe(2);
    expect(t.macros.map((m) => [m.macro, m.eaten, m.planned, m.percent])).toEqual([
      ['kcal', 430, 920, 47], ['protein', 19, 47, 40],
    ]);
  });

  it('measures against the plan’s daily targets when it has them', () => {
    const t = dayTotals({ ...plan, targets: { kcal: 2000 } }, [log('breakfast'), log('lunch')], '2026-12-20');
    expect(t.plannedFrom).toBe('targets');
    expect(t.macros).toEqual([{ macro: 'kcal', eaten: 920, planned: 2000, percent: 46 }]);
  });

  it('shows meals only when the plan has no macros', () => {
    const bare: MealPlan = { ...plan, meals: { breakfast: { options: [{ items: [{ name: 'Oats' }] }] } } };
    const t = dayTotals(bare, [], '2026-12-20');
    expect(t.macros).toEqual([]);
    expect(t.mealsPlanned).toBe(1);
  });

  it('edits changes and extras for the day', () => {
    let l = withAmount(log('breakfast'), porridge, 0, 90);
    expect(l.changes).toEqual({ '0': 90 });
    l = withAmount(l, porridge, 0, 60);
    expect('changes' in l).toBe(false);
    l = withExtras(l, [{ name: 'Banana' }]);
    expect(l.extras).toHaveLength(1);
    expect('extras' in withExtras(l, [])).toBe(false);
  });

  it('matches each logged day against the plan, skipping days with nothing eaten', () => {
    const at = (date: string, slot: 'breakfast' | 'lunch', eaten = true): MealLog => ({ id: `${date}:${slot}`, date, slot, eaten });
    const logs = [at('2026-12-17', 'breakfast'), at('2026-12-17', 'lunch'), at('2026-12-18', 'breakfast', false), at('2026-12-19', 'lunch'), at('2026-12-20', 'breakfast')];
    expect(loggedDays(logs)).toEqual(['2026-12-17', '2026-12-19', '2026-12-20']);
    const kcal = dailyMatch(plan, logs, 'kcal');
    expect(kcal).toEqual([
      { date: '2026-12-17', percent: 100 }, { date: '2026-12-19', percent: 65 }, { date: '2026-12-20', percent: 35 },
    ]);
    expect(dailyMatch(plan, logs, 'meals').map((d) => d.percent)).toEqual([100, 50, 50]);
    expect(dailyMatch(plan, logs, 'fat')).toEqual([]);
    expect(matchMeasures(plan, logs, '2026-12-20')).toEqual(['kcal', 'protein']);
    // Today is still going, so the average is over earlier days.
    expect(matchSummary(kcal, '2026-12-20')).toEqual({ average: 83, days: 2, inBand: 1 });
    expect(matchSummary([{ date: '2026-12-20', percent: 35 }], '2026-12-20')).toEqual({ average: 35, days: 1, inBand: 0 });
    expect(matchSummary([], '2026-12-20')).toBe(null);
  });
});
