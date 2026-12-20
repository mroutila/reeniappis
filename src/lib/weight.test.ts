import { describe, expect, it } from 'vitest';
import { checkWeight, convert, dayKeyOf, movingAverage, weightSummary } from './weight.ts';
import type { WeightEntry } from './types.ts';

const e = (date: string, weight: number, unit: 'kg' | 'lb' = 'kg'): WeightEntry => ({ date, weight, unit });

describe('weight log', () => {
  it('keys readings by local day and converts units', () => {
    expect(dayKeyOf(new Date(2026, 11, 5, 23, 30))).toBe('2026-12-05');
    expect(convert(80, 'kg', 'lb')).toBe(176.4);
    expect(convert(176.4, 'lb', 'kg')).toBe(80);
  });

  it('averages the 7 calendar days ending on each reading', () => {
    const s = movingAverage([e('2026-12-01', 80), e('2026-12-03', 79), e('2026-12-07', 78), e('2026-12-10', 78.5)], 'kg');
    expect(s.map((p) => p.average)).toEqual([80, 79.5, 79, 78.3]);
  });

  it('sorts readings and mixes units into one', () => {
    const s = movingAverage([e('2026-12-02', 176.4, 'lb'), e('2026-12-01', 81)], 'kg');
    expect(s.map((p) => p.weight)).toEqual([81, 80]);
  });

  it('summarises the latest average and its change over up to 4 weeks', () => {
    const entries: WeightEntry[] = [];
    for (let d = 1; d <= 29; d++) entries.push(e(`2026-11-${String(d).padStart(2, '0')}`, 80 - d * 0.05));
    const s = weightSummary(entries, 'kg');
    expect(s?.average).toBe(78.7);
    expect(s?.change?.weeks).toBe(4);
    // The average of days 23–29 (78.7) vs the first reading's average (79.95, shown as 80.0).
    expect(s?.change?.amount).toBe(-1.3);
  });

  it('leaves out the change until there is a week of readings', () => {
    expect(weightSummary([e('2026-12-01', 80), e('2026-12-04', 79.6)], 'kg')?.change).toBe(undefined);
    expect(weightSummary([], 'kg')).toBe(null);
  });

  it('rejects implausible readings', () => {
    expect(checkWeight(null, 'kg')).toBe('Enter your weight.');
    expect(checkWeight(8, 'kg')).toBe("That doesn't look like a body weight in kg.");
    expect(checkWeight(78.5, 'kg')).toBe(null);
    expect(checkWeight(175, 'lb')).toBe(null);
  });
});
