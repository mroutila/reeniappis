/** What was actually eaten on a day: the plan with that day's changes, and totals against the plan. */
import { chosenOption, MACROS, type Macro, mealLogFor, optionMacro, plannedSlots, sumMacro } from './meals.ts';
import type { FoodItem, MealLog, MealOption, MealPlan, MealSlot } from './types.ts';

const round1 = (n: number) => Math.round(n * 10) / 10;

/** A food at a different amount; its macros (given for its own amount) scale with it. */
export function scaleItem(it: FoodItem, amount: number): FoodItem {
  const next: FoodItem = { ...it, amount };
  if (it.amount !== undefined && it.amount > 0) {
    const f = amount / it.amount;
    for (const m of MACROS) if (it[m] !== undefined) next[m] = round1((it[m] as number) * f);
  }
  return next;
}

export interface DayItem {
  item: FoodItem;
  /** The planned amount, when today's differs. */
  plannedAmount?: number;
  extra: boolean;
}

/** The chosen option's foods with today's amounts, then today's extras. */
export function dayItems(o: MealOption, log: MealLog | undefined): DayItem[] {
  const changed = o.items.map((it, i): DayItem => {
    const a = log?.changes?.[String(i)];
    return a !== undefined && a !== it.amount ? { item: scaleItem(it, a), plannedAmount: it.amount, extra: false } : { item: it, extra: false };
  });
  return [...changed, ...(log?.extras ?? []).map((item) => ({ item, extra: true }))];
}

/** Does the day differ from the plan for this meal? */
export const hasChanges = (log: MealLog | undefined): boolean =>
  !!log && (Object.keys(log.changes ?? {}).length > 0 || (log.extras?.length ?? 0) > 0);

/**
 * A macro for a meal as eaten that day. When the foods carry the macro, today's amounts count;
 * when only the option has a total (macros per meal), that total is used as is. Extras add on top.
 */
export function eatenMacro(o: MealOption, log: MealLog | undefined, m: Macro): number | undefined {
  const items = dayItems(o, log);
  const planFoods = sumMacro(o.items, m) !== undefined;
  const base = planFoods ? sumMacro(items.filter((d) => !d.extra).map((d) => d.item), m) : o[m];
  const extras = sumMacro(items.filter((d) => d.extra).map((d) => d.item), m);
  if (base === undefined && extras === undefined) return undefined;
  return round1((base ?? 0) + (extras ?? 0));
}

export interface MacroTotal {
  macro: Macro;
  eaten: number;
  planned: number;
  /** eaten ÷ planned × 100, rounded. */
  percent: number;
}

export interface DayTotals {
  macros: MacroTotal[];
  mealsEaten: number;
  mealsPlanned: number;
  /** Where "planned" comes from: the plan's daily targets, or the sum of the chosen meals. */
  plannedFrom: 'targets' | 'meals';
}

/** The option chosen for a slot on a day. */
function optionFor(plan: MealPlan, logs: MealLog[], date: string, slot: MealSlot): MealOption | undefined {
  const meal = plan.meals[slot];
  if (!meal) return undefined;
  return meal.options[chosenOption(logs, date, slot, meal)] ?? meal.options[0];
}

/**
 * Totals for a day. Planned per macro = the plan's daily target when it has one, otherwise the sum
 * of the day's chosen options as planned. Eaten = meals ticked eaten, with the day's changes.
 * Macros with nothing planned are left out.
 */
export function dayTotals(plan: MealPlan, logs: MealLog[], date: string): DayTotals {
  const slots = plannedSlots(plan);
  const useTargets = !!plan.targets && Object.values(plan.targets).some((v) => typeof v === 'number' && v > 0);
  const macros: MacroTotal[] = [];
  for (const m of MACROS) {
    let planned: number | undefined;
    let eaten = 0;
    for (const slot of slots) {
      const o = optionFor(plan, logs, date, slot);
      if (!o) continue;
      const p = optionMacro(o, m);
      if (p !== undefined) planned = (planned ?? 0) + p;
      const log = mealLogFor(logs, date, slot);
      if (log?.eaten) eaten += eatenMacro(o, log, m) ?? 0;
    }
    if (useTargets) planned = plan.targets?.[m];
    if (planned === undefined || planned <= 0) continue;
    macros.push({ macro: m, eaten: round1(eaten), planned: round1(planned), percent: Math.round((eaten / planned) * 100) });
  }
  const mealsEaten = slots.filter((s) => mealLogFor(logs, date, s)?.eaten).length;
  return { macros, mealsEaten, mealsPlanned: slots.length, plannedFrom: useTargets ? 'targets' : 'meals' };
}

/** Today's change of one food's amount; going back to the planned amount removes the change. */
export function withAmount(log: MealLog, o: MealOption, index: number, amount: number | undefined): MealLog {
  const changes = { ...(log.changes ?? {}) };
  if (amount === undefined || amount === o.items[index]?.amount) delete changes[String(index)];
  else changes[String(index)] = amount;
  const { changes: _old, ...rest } = log;
  return Object.keys(changes).length ? { ...rest, changes } : rest;
}

export function withExtras(log: MealLog, extras: FoodItem[]): MealLog {
  const { extras: _old, ...rest } = log;
  return extras.length ? { ...rest, extras } : rest;
}

/** Back to the plan for this meal today. */
export function resetDay(log: MealLog): MealLog {
  const { changes: _c, extras: _e, ...rest } = log;
  return rest;
}

export const MACRO_LABELS: Record<Macro, string> = { kcal: 'Energy', protein: 'Protein', carbs: 'Carbs', fat: 'Fat' };
export const macroUnit = (m: Macro) => (m === 'kcal' ? 'kcal' : 'g');

export type MatchMeasure = Macro | 'meals';

export interface DayMatch {
  date: string;
  /** Eaten ÷ planned × 100 for the chosen measure. */
  percent: number;
}

/** Days with at least one meal marked eaten, oldest first. Days with nothing logged are not listed. */
export function loggedDays(logs: MealLog[]): string[] {
  return [...new Set(logs.filter((l) => l.eaten).map((l) => l.date))].sort();
}

/**
 * How well each logged day matched the plan, for one macro (or meals eaten). Measured against the
 * given (current) meal plan, as earlier plans aren't kept per day.
 */
export function dailyMatch(plan: MealPlan, logs: MealLog[], measure: MatchMeasure): DayMatch[] {
  const out: DayMatch[] = [];
  for (const date of loggedDays(logs)) {
    const t = dayTotals(plan, logs, date);
    if (measure === 'meals') {
      if (t.mealsPlanned > 0) out.push({ date, percent: Math.round((t.mealsEaten / t.mealsPlanned) * 100) });
      continue;
    }
    const m = t.macros.find((x) => x.macro === measure);
    if (m) out.push({ date, percent: m.percent });
  }
  return out;
}

/** The measures a plan can be matched on: its macros, or meals when it has none. */
export function matchMeasures(plan: MealPlan, logs: MealLog[], today: string): MatchMeasure[] {
  const macros = dayTotals(plan, logs, today).macros.map((m) => m.macro);
  return macros.length ? macros : ['meals'];
}

export interface MatchSummary {
  /** Average over finished days (today is still going), or over today when it's the only day. */
  average: number;
  days: number;
  /** Finished days within 90–110%. */
  inBand: number;
}

export const BAND = { lo: 90, hi: 110 };

export function matchSummary(days: DayMatch[], today: string): MatchSummary | null {
  const done = days.filter((d) => d.date < today);
  const counted = done.length ? done : days;
  if (counted.length === 0) return null;
  const average = Math.round(counted.reduce((a, d) => a + d.percent, 0) / counted.length);
  return { average, days: counted.length, inBand: counted.filter((d) => d.percent >= BAND.lo && d.percent <= BAND.hi).length };
}
