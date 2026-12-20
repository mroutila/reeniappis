/** Body weight log: one reading per local day, a 7-day moving average, and a short summary. */
import type { Unit, WeightEntry } from './types.ts';

const LB_PER_KG = 2.2046226218;
const DAY = 864e5;
export const MIN_WEIGHT = 20;
export const MAX_WEIGHT = 700;

/** Convert between kg and lb, rounded to 0.1. */
export function convert(weight: number, from: Unit, to: Unit): number {
  if (from === to) return weight;
  const v = from === 'kg' ? weight * LB_PER_KG : weight / LB_PER_KG;
  return Math.round(v * 10) / 10;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Local calendar day as "YYYY-MM-DD" (the key: one reading per day). */
export function dayKeyOf(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** "YYYY-MM-DD" → local midnight as a time value. */
export function dayTime(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

/** Readings converted to one unit, oldest first. */
export function inUnit(entries: WeightEntry[], unit: Unit): { date: string; weight: number }[] {
  return [...entries]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((e) => ({ date: e.date, weight: convert(e.weight, e.unit, unit) }));
}

/**
 * For each reading, the average of readings in the 7 days ending that day (calendar days, so
 * gaps in logging don't stretch the window). Smooths out day-to-day swings from fluid and food.
 */
export function movingAverage(entries: WeightEntry[], unit: Unit, days = 7): { date: string; weight: number; average: number }[] {
  const list = inUnit(entries, unit);
  return list.map((e) => {
    const end = dayTime(e.date);
    const window = list.filter((x) => {
      const t = dayTime(x.date);
      return t <= end && t > end - days * DAY;
    });
    const avg = window.reduce((s, x) => s + x.weight, 0) / window.length;
    return { ...e, average: Math.round(avg * 10) / 10 };
  });
}

export interface WeightSummary {
  /** Latest 7-day average. */
  average: number;
  latest: { date: string; weight: number };
  /** Change in the 7-day average over up to 4 weeks; missing with less than a week of readings. */
  change?: { amount: number; weeks: number };
}

export function weightSummary(entries: WeightEntry[], unit: Unit): WeightSummary | null {
  const series = movingAverage(entries, unit);
  const last = series.at(-1);
  if (!last) return null;
  const lastT = dayTime(last.date);
  const summary: WeightSummary = { average: last.average, latest: { date: last.date, weight: last.weight } };
  const first = series[0];
  if (lastT - dayTime(first.date) < 7 * DAY) return summary;
  // Compare with the reading closest to 4 weeks earlier (or the first one, if the log is shorter).
  const target = lastT - 28 * DAY;
  const earlier = [...series].reverse().find((p) => dayTime(p.date) <= target) ?? first;
  const weeks = Math.max(1, Math.round((lastT - dayTime(earlier.date)) / (7 * DAY)));
  summary.change = { amount: Math.round((last.average - earlier.average) * 10) / 10, weeks };
  return summary;
}

/** A plausible reading, or an error message. */
export function checkWeight(weight: number | null, unit: Unit): string | null {
  if (weight == null || !Number.isFinite(weight)) return 'Enter your weight.';
  const kg = convert(weight, unit, 'kg');
  if (kg < MIN_WEIGHT || kg > convert(MAX_WEIGHT, 'kg', 'kg')) return `That doesn't look like a body weight in ${unit}.`;
  return null;
}
