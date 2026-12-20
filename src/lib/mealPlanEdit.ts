/** Pure editing actions for the meal plan editor. Each returns a new plan; nothing is mutated. */
import { mealPlanToObject, parseMealPlan, SLOTS } from './meals.ts';
import { move } from './planEdit.ts';
import type { FoodItem, Meal, MealOption, MealPlan, MealSlot } from './types.ts';
import { uid } from './util.ts';

export function newMealPlan(now: Date = new Date()): MealPlan {
  return { id: uid(), name: 'My meals', importedAt: now.toISOString(), meals: { breakfast: { options: [{ items: [] }] } } };
}

/** A copy to change into a new version; a new id, so it's a separate plan. */
export function duplicateMealPlan(p: MealPlan, now: Date = new Date()): MealPlan {
  const copy = JSON.parse(JSON.stringify(p)) as MealPlan;
  return { ...copy, id: uid(), name: `${p.name} (copy)`, importedAt: now.toISOString() };
}

const mapMeal = (p: MealPlan, slot: MealSlot, f: (m: Meal) => Meal): MealPlan => {
  const m = p.meals[slot];
  return m ? { ...p, meals: { ...p.meals, [slot]: f(m) } } : p;
};
const mapOption = (p: MealPlan, slot: MealSlot, oi: number, f: (o: MealOption) => MealOption): MealPlan =>
  mapMeal(p, slot, (m) => ({ ...m, options: m.options.map((o, i) => (i === oi ? f(o) : o)) }));

export const renameMealPlan = (p: MealPlan, name: string): MealPlan => ({ ...p, name });

/** Set or clear (undefined) one daily target. Empty targets are dropped. */
export function setTarget(p: MealPlan, key: 'kcal' | 'protein' | 'carbs' | 'fat', value: number | undefined): MealPlan {
  const targets = { ...(p.targets ?? {}) };
  if (value === undefined) delete targets[key];
  else targets[key] = value;
  const { targets: _old, ...rest } = p;
  return Object.keys(targets).length ? { ...rest, targets } : rest;
}

/** Turn a meal on (with one empty option) or off. */
export function setMealEnabled(p: MealPlan, slot: MealSlot, on: boolean): MealPlan {
  const meals = { ...p.meals };
  if (on) meals[slot] = meals[slot] ?? { options: [{ items: [] }] };
  else delete meals[slot];
  return { ...p, meals };
}

export function setMealNotes(p: MealPlan, slot: MealSlot, notes: string): MealPlan {
  return mapMeal(p, slot, (m) => ({ ...m, notes }));
}

export function addOption(p: MealPlan, slot: MealSlot): MealPlan {
  return mapMeal(p, slot, (m) => ({ ...m, options: [...m.options, { name: '', items: [] }] }));
}

/** A meal keeps at least one option. */
export function removeOption(p: MealPlan, slot: MealSlot, oi: number): MealPlan {
  return mapMeal(p, slot, (m) => (m.options.length <= 1 ? m : { ...m, options: m.options.filter((_, i) => i !== oi) }));
}

export function moveOption(p: MealPlan, slot: MealSlot, oi: number, dir: -1 | 1): MealPlan {
  return mapMeal(p, slot, (m) => ({ ...m, options: move(m.options, oi, dir) }));
}

export type OptionFields = Partial<Pick<MealOption, 'name' | 'notes' | 'kcal' | 'protein' | 'carbs' | 'fat'>>;

/** Change an option's name, notes or totals; an undefined value removes the field. */
export function updateOption(p: MealPlan, slot: MealSlot, oi: number, patch: OptionFields): MealPlan {
  return mapOption(p, slot, oi, (o) => {
    const next: MealOption = { ...o };
    for (const [k, v] of Object.entries(patch) as [keyof OptionFields, string | number | undefined][]) {
      if (v === undefined) delete next[k];
      else (next as unknown as Record<string, unknown>)[k] = v;
    }
    return next;
  });
}

export function addFood(p: MealPlan, slot: MealSlot, oi: number): MealPlan {
  return mapOption(p, slot, oi, (o) => ({ ...o, items: [...o.items, { name: '', unit: 'g' }] }));
}

export function removeFood(p: MealPlan, slot: MealSlot, oi: number, fi: number): MealPlan {
  return mapOption(p, slot, oi, (o) => ({ ...o, items: o.items.filter((_, i) => i !== fi) }));
}

export function moveFood(p: MealPlan, slot: MealSlot, oi: number, fi: number, dir: -1 | 1): MealPlan {
  return mapOption(p, slot, oi, (o) => ({ ...o, items: move(o.items, fi, dir) }));
}

export type FoodFields = Partial<FoodItem>;

/** Change a food; an undefined value removes that field (e.g. clearing its kcal). */
export function updateFood(p: MealPlan, slot: MealSlot, oi: number, fi: number, patch: FoodFields): MealPlan {
  return mapOption(p, slot, oi, (o) => ({
    ...o,
    items: o.items.map((it, i) => {
      if (i !== fi) return it;
      const next: FoodItem = { ...it };
      for (const [k, v] of Object.entries(patch) as [keyof FoodItem, string | number | undefined][]) {
        if (v === undefined) delete next[k];
        else (next as unknown as Record<string, unknown>)[k] = v;
      }
      return next;
    }),
  }));
}

/**
 * Problems that stop saving, in the same plain words as the importer (the plan is checked by
 * running it through the importer). On success, returns the cleaned plan (trimmed text, empty
 * names and notes dropped) keeping the original id and date.
 */
export function checkMealPlan(p: MealPlan): { ok: true; plan: MealPlan } | { ok: false; errors: string[] } {
  // Empty option names would export as "" and fail; drop them first.
  const tidy: MealPlan = {
    ...p,
    meals: Object.fromEntries(
      Object.entries(p.meals).map(([k, m]) => [
        k,
        m && {
          ...m,
          options: m.options.map((o) => {
            const c: MealOption = { ...o };
            if (!c.name?.trim()) delete c.name;
            if (!c.notes?.trim()) delete c.notes;
            return c;
          }),
          ...(m.notes?.trim() ? { notes: m.notes } : { notes: undefined }),
        },
      ]),
    ) as MealPlan['meals'],
  };
  for (const m of Object.values(tidy.meals)) if (m && m.notes === undefined) delete m.notes;
  const r = parseMealPlan(mealPlanToObject(tidy));
  if (!r.ok) return r;
  return { ok: true, plan: { ...r.plan, id: p.id, importedAt: p.importedAt } };
}

/** Which meal plan is active after deleting one: unchanged unless the active one went. */
export function activeMealAfterDelete(plans: MealPlan[], deletedId: string, activeId: string | undefined): string | undefined {
  const newest = (list: MealPlan[]) => [...list].sort((a, b) => (a.importedAt < b.importedAt ? 1 : -1))[0];
  const current = plans.find((p) => p.id === activeId) ?? newest(plans);
  if (current && current.id !== deletedId) return current.id;
  return newest(plans.filter((p) => p.id !== deletedId))?.id;
}

export { SLOTS };
