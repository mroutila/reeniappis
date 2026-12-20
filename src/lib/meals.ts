/** Meal plans: five fixed meals, the same every day. Parsing, export and daily ticks. */
import type { FoodItem, Meal, MealLog, MealOption, MealPlan, MealSlot } from './types.ts';
import { uid } from './util.ts';

export const SLOTS: { key: MealSlot; label: string; fi: string }[] = [
  { key: 'breakfast', label: 'Breakfast', fi: 'aamupala' },
  { key: 'snack', label: 'Snack', fi: 'välipala' },
  { key: 'lunch', label: 'Lunch', fi: 'lounas' },
  { key: 'dinner', label: 'Dinner', fi: 'illallinen' },
  { key: 'evening', label: 'Evening snack', fi: 'iltapala' },
];

export const MACROS = ['kcal', 'protein', 'carbs', 'fat'] as const;
export type Macro = (typeof MACROS)[number];

export const MAX_ITEMS = 30;
export const MAX_FOOD_NAME = 80;
export const MAX_MEAL_NOTE = 300;
export const MAX_OPTIONS = 6;
export const MAX_OPTION_NAME = 40;
export const MAX_OPTION_NOTE = 600;
const MAX_AMOUNT = 100000;

/** "breakfast", "Breakfast", "aamupala", "Aamupala", "valipala" → slot key. */
export function slotFromKey(key: string): MealSlot | undefined {
  const k = key.trim().toLowerCase();
  const plain = k.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  return SLOTS.find((s) => s.key === k || s.fi === k || s.fi.normalize('NFKD').replace(/[\u0300-\u036f]/g, '') === plain)?.key;
}

/** Foods of one meal option; problems are added to `errors`, valid foods returned. */
export function parseItems(rawItems: unknown[], label: string, errors: string[]): FoodItem[] {
  const items: FoodItem[] = [];
  rawItems.forEach((it: unknown, i: number) => {
    const at = `${label}, food ${i + 1}`;
    if (!isObj(it)) {
      errors.push(`${at}: must be an object.`);
      return;
    }
    const foodName = typeof it.food === 'string' ? it.food.trim() : typeof it.name === 'string' ? it.name.trim() : '';
    const where = foodName ? `${label}, ${foodName}` : at;
    const before = errors.length;
    if (!foodName) errors.push(`${at}: missing "food" (its name).`);
    else if (foodName.length > MAX_FOOD_NAME) errors.push(`${at}: the name can be at most ${MAX_FOOD_NAME} characters.`);
    if (it.amount !== undefined && (!isNum(it.amount) || it.amount < 0 || it.amount > MAX_AMOUNT)) errors.push(`${where}: "amount" must be a number of 0 or more.`);
    if (it.unit !== undefined && (typeof it.unit !== 'string' || it.unit.trim().length > 12)) errors.push(`${where}: "unit" must be short text, like "g" or "pcs".`);
    for (const m of MACROS) {
      if (it[m] !== undefined && (!isNum(it[m]) || (it[m] as number) < 0 || (it[m] as number) > MAX_AMOUNT)) {
        errors.push(`${where}: "${m}" must be a number of 0 or more.`);
      }
    }
    if (errors.length !== before) return;
    const item: FoodItem = { name: foodName };
    if (isNum(it.amount)) item.amount = it.amount;
    if (typeof it.unit === 'string' && it.unit.trim()) item.unit = it.unit.trim();
    for (const m of MACROS) if (isNum(it[m])) item[m] = it[m] as number;
    items.push(item);
  });
  return items;
}

export type MealParseResult = { ok: true; plan: MealPlan } | { ok: false; errors: string[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Validate a meal plan from JSON text or an object. A meal has either one list of foods,
 * `"breakfast": { "items": [ … ] }`, or alternatives to pick from each day,
 * `"breakfast": { "options": [{ "name": "Porridge", "items": [ … ] }, { "name": "Omelette", "items": [ … ] }] }`.
 * A food: `{ "food": "Oat porridge", "amount": 80, "unit": "g", "kcal": 300 }`.
 * Meal keys may be English or Finnish. Foods may be named with "food" or "name". All problems are listed at once.
 */
export function parseMealPlan(input: unknown, now: Date = new Date()): MealParseResult {
  let data: unknown = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input);
    } catch (e) {
      return { ok: false, errors: [`This isn't valid JSON: ${(e as Error).message}`] };
    }
  }
  if (!isObj(data)) return { ok: false, errors: ['The meal plan must be a JSON object with "name" and "meals".'] };
  const errors: string[] = [];
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!name) errors.push('Meal plan: "name" is missing.');
  if (!isObj(data.meals)) {
    errors.push('Meal plan: "meals" must be an object with breakfast, snack, lunch, dinner and/or evening.');
    return { ok: false, errors };
  }

  const meals: Partial<Record<MealSlot, Meal>> = {};
  for (const [key, raw] of Object.entries(data.meals)) {
    const slot = slotFromKey(key);
    if (!slot) {
      errors.push(`"${key}" isn't a meal. Use breakfast, snack, lunch, dinner, evening (or aamupala, välipala, lounas, illallinen, iltapala).`);
      continue;
    }
    const label = SLOTS.find((s) => s.key === slot)?.label ?? slot;
    if (meals[slot]) {
      errors.push(`${label} appears twice.`);
      continue;
    }
    if (!isObj(raw)) {
      errors.push(`${label}: must be an object with "items".`);
      continue;
    }
    let notes = '';
    if (raw.notes !== undefined) {
      if (typeof raw.notes !== 'string') errors.push(`${label}: "notes" must be text.`);
      else if (raw.notes.trim().length > MAX_MEAL_NOTE) errors.push(`${label}: notes can be at most ${MAX_MEAL_NOTE} characters.`);
      else notes = raw.notes.trim();
    }
    if (raw.items !== undefined && raw.options !== undefined) {
      errors.push(`${label}: use either "items" (one choice) or "options" (alternatives), not both.`);
      continue;
    }
    let rawOptions: unknown[];
    if (raw.options !== undefined) {
      if (!Array.isArray(raw.options) || raw.options.length === 0) {
        errors.push(`${label}: "options" must be a list with at least one option.`);
        continue;
      }
      if (raw.options.length > MAX_OPTIONS) errors.push(`${label}: at most ${MAX_OPTIONS} options.`);
      rawOptions = raw.options.slice(0, MAX_OPTIONS);
    } else {
      rawOptions = [{ items: raw.items === undefined ? [] : raw.items }];
    }
    const options: MealOption[] = [];
    const several = rawOptions.length > 1 || raw.options !== undefined;
    rawOptions.forEach((opt: unknown, oi: number) => {
      const optLabel = several ? `${label}, option ${oi + 1}` : label;
      if (!isObj(opt)) {
        errors.push(`${optLabel}: must be an object with "items".`);
        return;
      }
      const optName = typeof opt.name === 'string' ? opt.name.trim() : '';
      if (opt.name !== undefined && typeof opt.name !== 'string') errors.push(`${optLabel}: "name" must be text.`);
      else if (optName.length > MAX_OPTION_NAME) errors.push(`${optLabel}: the name can be at most ${MAX_OPTION_NAME} characters.`);
      const where = optName ? `${label}, ${optName}` : optLabel;
      const rawItems = opt.items === undefined ? [] : opt.items;
      if (!Array.isArray(rawItems)) {
        errors.push(`${where}: "items" must be a list.`);
        return;
      }
      if (rawItems.length > MAX_ITEMS) errors.push(`${where}: at most ${MAX_ITEMS} foods.`);
      const items = parseItems(rawItems.slice(0, MAX_ITEMS), where, errors);
      const option: MealOption = optName ? { name: optName, items } : { items };
      if (opt.notes !== undefined) {
        if (typeof opt.notes !== 'string') errors.push(`${where}: "notes" must be text.`);
        else if (opt.notes.trim().length > MAX_OPTION_NOTE) errors.push(`${where}: notes can be at most ${MAX_OPTION_NOTE} characters.`);
        else if (opt.notes.trim()) option.notes = opt.notes.trim();
      }
      for (const m of MACROS) {
        if (opt[m] === undefined) continue;
        if (!isNum(opt[m]) || (opt[m] as number) < 0 || (opt[m] as number) > MAX_AMOUNT) errors.push(`${where}: "${m}" must be a number of 0 or more.`);
        else option[m] = opt[m] as number;
      }
      options.push(option);
    });
    meals[slot] = notes ? { notes, options } : { options };
  }
  if (Object.keys(meals).length === 0 && errors.length === 0) errors.push('Meal plan: add at least one meal.');
  let targets: MealPlan['targets'];
  if (data.targets !== undefined) {
    if (!isObj(data.targets)) errors.push('Meal plan: "targets" must be an object like { "kcal": 2800, "protein": 140 }.');
    else {
      targets = {};
      for (const m of MACROS) {
        const v = data.targets[m];
        if (v === undefined) continue;
        if (!isNum(v) || v < 0 || v > MAX_AMOUNT) errors.push(`Meal plan targets: "${m}" must be a number of 0 or more.`);
        else targets[m] = v;
      }
    }
  }
  if (errors.length > 0) return { ok: false, errors };
  const plan: MealPlan = { id: uid(), name, importedAt: now.toISOString(), meals };
  if (targets && Object.keys(targets).length > 0) plan.targets = targets;
  return { ok: true, plan };
}

/** The meal plan in the import format, meals in day order. */
export function mealPlanToObject(plan: MealPlan) {
  const meals: Record<string, unknown> = {};
  for (const s of SLOTS) {
    const m = plan.meals[s.key];
    if (!m) continue;
    const foods = (items: FoodItem[]) => items.map(({ name, ...rest }) => ({ food: name, ...rest }));
    // One unnamed option is written the simple way, as "items".
    const totals = (o: MealOption) => Object.fromEntries(MACROS.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
    const simple = m.options.length === 1 && !m.options[0].name && !m.options[0].notes && Object.keys(totals(m.options[0])).length === 0;
    meals[s.key] = {
      ...(m.notes ? { notes: m.notes } : {}),
      ...(simple
        ? { items: foods(m.options[0].items) }
        : {
            options: m.options.map((o) => ({
              ...(o.name ? { name: o.name } : {}),
              ...(o.notes ? { notes: o.notes } : {}),
              ...totals(o),
              items: foods(o.items),
            })),
          }),
    };
  }
  return { name: plan.name, ...(plan.targets ? { targets: plan.targets } : {}), meals };
}

export const mealPlanToJson = (plan: MealPlan): string => `${JSON.stringify(mealPlanToObject(plan), null, 2)}\n`;

/** Slots the plan has, in day order. */
export const plannedSlots = (plan: MealPlan): MealSlot[] => SLOTS.map((s) => s.key).filter((k) => plan.meals[k]);

export const mealLogId = (date: string, slot: MealSlot) => `${date}:${slot}`;

/** That day's log for a meal, if any. */
export const mealLogFor = (logs: MealLog[], date: string, slot: MealSlot): MealLog | undefined => logs.find((l) => l.id === mealLogId(date, slot));

/** "Porridge", or "Option 2" for an unnamed option. */
export const optionLabel = (o: MealOption, index: number): string => o.name || `Option ${index + 1}`;

/**
 * Which option to show for a meal on a day: the one chosen that day; otherwise the one chosen
 * most recently before (people tend to repeat); otherwise the first.
 */
export function chosenOption(logs: MealLog[], date: string, slot: MealSlot, meal: Meal): number {
  const valid = (i: number | undefined): i is number => typeof i === 'number' && i >= 0 && i < meal.options.length;
  const today = mealLogFor(logs, date, slot);
  if (valid(today?.option)) return today.option;
  const earlier = logs
    .filter((l) => l.slot === slot && l.date < date && valid(l.option))
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  return earlier?.option ?? 0;
}

type LegacyMeal = { notes?: string; items?: FoodItem[]; options?: MealOption[] };

/** Meal plans saved before alternatives existed store `items` on the meal; turn that into one option. */
export function normalizeMealPlan(plan: MealPlan): MealPlan {
  const meals: Partial<Record<MealSlot, Meal>> = {};
  for (const [slot, raw] of Object.entries(plan.meals) as [MealSlot, LegacyMeal][]) {
    if (!raw) continue;
    const options = Array.isArray(raw.options) && raw.options.length > 0 ? raw.options : [{ items: Array.isArray(raw.items) ? raw.items : [] }];
    meals[slot] = raw.notes ? { notes: raw.notes, options } : { options };
  }
  return { ...plan, meals };
}

/** Was this meal ticked eaten on this day? */
export function isEaten(logs: MealLog[], date: string, slot: MealSlot): boolean {
  return logs.some((l) => l.id === mealLogId(date, slot) && l.eaten);
}

/** "Oat porridge 80 g" / "Banana 1 pcs" / "Coffee". */
export function itemLabel(it: FoodItem): string {
  if (it.amount === undefined) return it.name;
  const n = Math.round(it.amount * 10) / 10;
  return `${it.name} ${n}${it.unit ? ` ${it.unit}` : ''}`;
}

/** Sum of a macro over items; undefined when no item has it. */
export function sumMacro(items: FoodItem[], m: Macro): number | undefined {
  const values = items.map((it) => it[m]).filter((v): v is number => typeof v === 'number');
  if (values.length === 0) return undefined;
  return Math.round(values.reduce((a, b) => a + b, 0) * 10) / 10;
}

/** "450 kcal · P 30 g" style line for a meal, or '' when it has no macros. */
export function macroLine(items: FoodItem[]): string {
  const parts: string[] = [];
  const kcal = sumMacro(items, 'kcal');
  if (kcal !== undefined) parts.push(`${kcal} kcal`);
  const p = sumMacro(items, 'protein');
  if (p !== undefined) parts.push(`P ${p} g`);
  const c = sumMacro(items, 'carbs');
  if (c !== undefined) parts.push(`C ${c} g`);
  const f = sumMacro(items, 'fat');
  if (f !== undefined) parts.push(`F ${f} g`);
  return parts.join(' · ');
}

/** A macro for one meal option: the sum of its foods when they have it, else the option's own total. */
export function optionMacro(o: MealOption, m: Macro): number | undefined {
  return sumMacro(o.items, m) ?? o[m];
}

/** "614 kcal · P 25 g · C 86 g · F 18 g" for an option, or '' when it has no macros. */
export function optionMacroLine(o: MealOption): string {
  const parts: string[] = [];
  const kcal = optionMacro(o, 'kcal');
  if (kcal !== undefined) parts.push(`${kcal} kcal`);
  for (const [m, short] of [['protein', 'P'], ['carbs', 'C'], ['fat', 'F']] as const) {
    const v = optionMacro(o, m);
    if (v !== undefined) parts.push(`${short} ${v} g`);
  }
  return parts.join(' · ');
}
