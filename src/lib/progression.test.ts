import { describe, expect, it } from 'vitest';
import { nextWeight } from './progression.ts';
import type { Exercise, Override, Session, SetLog } from './types.ts';

const bench: Exercise = { id: 'bench', name: 'Bench press', kind: 'weight', sets: 3, repMin: 8, repMax: 10, increment: 2.5, start: 40 };
const pullups: Exercise = { id: 'pullups', name: 'Pull-ups', kind: 'bodyweight', sets: 3, repMin: 5, repMax: 8, increment: 0, start: 0 };

const set = (weight: number, reps: number | null, done = true): SetLog => ({ weight, reps, done });
let n = 0;
const session = (date: string, sets: SetLog[], exercise = 'Bench press', status: Session['status'] = 'done'): Session => ({
  id: `s${++n}`,
  date,
  workoutName: 'Day A',
  status,
  entries: [{ exercise, sets }],
});

describe('nextWeight', () => {
  it('returns the start weight the first time', () => {
    const s = nextWeight(bench, []);
    expect(s.weight).toBe(40);
    expect(s.source).toBe('start');
    expect(s.increased).toBe(false);
  });

  it('any mode: one top set at repMax triggers the increase', () => {
    const s = nextWeight(bench, [session('2026-12-01T10:00:00Z', [set(60, 10), set(60, 8), set(60, 7)])]);
    expect(s.weight).toBe(62.5);
    expect(s.increased).toBe(true);
    expect(s.amount).toBe(2.5);
    expect(s.reason).toContain('10 reps at 60 kg');
  });

  it('any mode: no set at repMax keeps the weight', () => {
    const s = nextWeight(bench, [session('2026-12-01T10:00:00Z', [set(60, 9), set(60, 9), set(60, 8)])]);
    expect(s.weight).toBe(60);
    expect(s.increased).toBe(false);
  });

  it('any mode: a lighter back-off set at repMax does not trigger', () => {
    const s = nextWeight(bench, [session('2026-12-01T10:00:00Z', [set(60, 9), set(60, 9), set(50, 12)])]);
    expect(s.weight).toBe(60);
    expect(s.increased).toBe(false);
  });

  it('all mode: triggers only when every completed set reaches repMax', () => {
    const miss = [session('2026-12-01T10:00:00Z', [set(60, 10), set(60, 10), set(60, 9)])];
    expect(nextWeight(bench, miss, undefined, 'all').weight).toBe(60);
    const hit = [session('2026-12-01T10:00:00Z', [set(60, 10), set(60, 11), set(60, 10)])];
    const s = nextWeight(bench, hit, undefined, 'all');
    expect(s.weight).toBe(62.5);
    expect(s.reason).toContain('All sets hit 10+ reps');
  });

  it('all mode: needs every planned set done, not just the ticked ones', () => {
    const one = [session('2026-12-01T10:00:00Z', [set(40, 10), set(40, null, false), set(40, null, false)])];
    expect(nextWeight(bench, one, undefined, 'all').weight).toBe(40);
    const all = [session('2026-12-01T10:00:00Z', [set(40, 10), set(40, 10), set(40, 11)])];
    expect(nextWeight(bench, all, undefined, 'all').weight).toBe(42.5);
  });

  it('ignores sets that are not ticked done', () => {
    const notDoneHit = [session('2026-12-01T10:00:00Z', [set(60, 10, false), set(60, 9)])];
    expect(nextWeight(bench, notDoneHit).weight).toBe(60);
    const heavierSkipped = [session('2026-12-01T10:00:00Z', [set(70, 5, false), set(60, 10)])];
    expect(nextWeight(bench, heavierSkipped).weight).toBe(62.5);
  });

  it('increment 0 keeps the weight and gives a hint at the top of the range', () => {
    const s = nextWeight(pullups, [session('2026-12-01T10:00:00Z', [set(0, 8), set(0, 8), set(0, 6)], 'Pull-ups')]);
    expect(s.weight).toBe(0);
    expect(s.increased).toBe(false);
    expect(s.reason).toBe('Top of range reached: add weight or reps');
  });

  it('uses the most recent session only', () => {
    const sessions = [
      session('2026-12-01T10:00:00Z', [set(60, 10)]),
      session('2026-12-03T10:00:00Z', [set(62.5, 8)]),
    ];
    const s = nextWeight(bench, sessions);
    expect(s.weight).toBe(62.5);
    expect(s.increased).toBe(false);
  });

  it('falls back to the previous session when the last one has no completed sets', () => {
    const sessions = [
      session('2026-12-01T10:00:00Z', [set(60, 10)]),
      session('2026-12-03T10:00:00Z', [set(62.5, null, false)]),
    ];
    expect(nextWeight(bench, sessions).weight).toBe(62.5);
  });

  it('ignores draft sessions', () => {
    const sessions = [
      session('2026-12-01T10:00:00Z', [set(60, 9)]),
      session('2026-12-03T10:00:00Z', [set(60, 10)], 'Bench press', 'draft'),
    ];
    expect(nextWeight(bench, sessions).weight).toBe(60);
  });

  it('an override applies once, then normal progression resumes', () => {
    const before = [session('2026-12-01T10:00:00Z', [set(60, 10)])];
    const override: Override = { exercise: 'bench', weight: 55, setAt: '2026-12-02T09:00:00Z' };
    const s = nextWeight(bench, before, override);
    expect(s.weight).toBe(55);
    expect(s.source).toBe('override');

    // The session that used the override is saved after it, so the override no longer applies.
    const after = [...before, session('2026-12-02T10:00:00Z', [set(55, 10), set(55, 10)])];
    const t = nextWeight(bench, after, override);
    expect(t.source).toBe('progression');
    expect(t.weight).toBe(57.5);
  });

  it('an override applies before any history exists', () => {
    const override: Override = { exercise: 'bench', weight: 50, setAt: '2026-12-02T09:00:00Z' };
    expect(nextWeight(bench, [], override).weight).toBe(50);
  });

  it('adds increments without float drift', () => {
    const ex: Exercise = { ...bench, increment: 0.2 };
    expect(nextWeight(ex, [session('2026-12-01T10:00:00Z', [set(20.1, 10)])]).weight).toBe(20.3);
  });

  it('follows the exercise id, so a renamed exercise keeps its history', () => {
    const logged: Session = {
      id: 'r1', date: '2026-12-01T10:00:00Z', workoutName: 'Day A', status: 'done',
      entries: [{ exerciseId: 'bench', exercise: 'Flat bench', sets: [set(60, 10)] }],
    };
    expect(nextWeight(bench, [logged]).weight).toBe(62.5);
    const other: Session = { ...logged, entries: [{ exerciseId: 'other', exercise: 'Bench press', sets: [set(60, 10)] }] };
    expect(nextWeight(bench, [other]).weight).toBe(40);
  });

  it('never raises timed exercises automatically', () => {
    const plank: Exercise = { id: 'plank', name: 'Plank', kind: 'time', sets: 3, repMin: 30, repMax: 45, increment: 0, start: 0 };
    const top = nextWeight(plank, [session('2026-12-01T10:00:00Z', [set(0, 45), set(0, 40)], 'Plank')]);
    expect(top.weight).toBe(0);
    expect(top.increased).toBe(false);
    expect(top.reason).toBe('Top of range reached: hold longer or make it harder');
    const below = nextWeight(plank, [session('2026-12-01T10:00:00Z', [set(0, 35)], 'Plank')]);
    expect(below.reason).toBe('Keep going: aim for 45 s');
    expect(nextWeight({ ...plank, increment: 5 }, [session('2026-12-01T10:00:00Z', [set(0, 45)], 'Plank')]).weight).toBe(0);
  });

  it('uses the given unit in the reason', () => {
    const s = nextWeight(bench, [session('2026-12-01T10:00:00Z', [set(135, 10)])], undefined, 'any', 'lb');
    expect(s.reason).toBe('10 reps at 135 lb → 137.5 lb');
  });
});
