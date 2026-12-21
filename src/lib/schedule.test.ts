import { describe, expect, it } from 'vitest';
import { parsePlan, planToObject } from './plan.ts';
import { removeWorkout, setSchedule, validatePlan } from './planEdit.ts';
import { dayKey, planOfSession, scheduleStatus, scheduleSummary, sessionsForPlan } from './schedule.ts';
import type { Plan, Session } from './types.ts';

const ex = { id: 'x', name: 'Row', kind: 'weight' as const, sets: 3, repMin: 8, repMax: 10, increment: 2, start: 20 };
const base: Plan = {
  id: 'p', name: 'P', unit: 'kg', importedAt: '2026-12-01T00:00:00.000Z',
  workouts: [
    { id: 'a', name: 'Strength A', exercises: [ex] },
    { id: 'b', name: 'Strength B', exercises: [ex] },
  ],
};
const weekdays: Plan = { ...base, schedule: { type: 'weekdays', days: { wed: 'a', sat: 'b' } } };
const rotation: Plan = { ...base, schedule: { type: 'rotation', order: ['a', 'b'] } };

// Local dates: Wed 2 Dec 2026, Thu 3 Dec, Sat 5 Dec.
const wed = new Date(2026, 11, 2, 18, 0);
const thu = new Date(2026, 11, 3, 18, 0);
const done = (workoutId: string, at: Date): Session => ({
  id: `${workoutId}-${at.getTime()}`, date: at.toISOString(), workoutId, workoutName: `Strength ${workoutId.toUpperCase()}`,
  status: 'done', entries: [],
});

describe('weekday schedule', () => {
  it('knows the local weekday', () => {
    expect(dayKey(wed)).toBe('wed');
  });

  it("shows today's workout", () => {
    const s = scheduleStatus(weekdays, [], wed);
    expect(s.kind).toBe('today');
    if (s.kind === 'today') expect(s.workout.id).toBe('a');
  });

  it('marks a rest day and names the next workout', () => {
    const s = scheduleStatus(weekdays, [], thu);
    expect(s.kind).toBe('rest');
    if (s.kind === 'rest') expect([s.next?.workout.id, s.next?.day]).toEqual(['b', 'sat']);
  });

  it('says when today is already done', () => {
    const s = scheduleStatus(weekdays, [done('a', new Date(2026, 11, 2, 9, 0))], wed);
    expect(s.kind).toBe('done');
    if (s.kind === 'done') expect(s.next?.day).toBe('sat');
  });
});

describe('rotation', () => {
  it('starts with the first workout, then follows the last one done', () => {
    expect(scheduleStatus(rotation, [], wed)).toEqual({ kind: 'next', workout: base.workouts[0] });
    const afterA = scheduleStatus(rotation, [done('a', new Date(2026, 11, 1, 9))], wed);
    expect(afterA.kind === 'next' && afterA.workout.id).toBe('b');
    const wraps = scheduleStatus(rotation, [done('a', new Date(2026, 11, 1, 9)), done('b', new Date(2026, 11, 1, 19))], wed);
    expect(wraps.kind === 'next' && wraps.workout.id).toBe('a');
  });

  it('works through a rotation that repeats a workout', () => {
    const c = { ...base.workouts[0], id: 'c', name: 'Strength C' };
    const p: Plan = { ...base, workouts: [...base.workouts, c], schedule: { type: 'rotation', order: ['a', 'b', 'a', 'c'] } };
    const sessions: Session[] = [];
    const seen: string[] = [];
    for (let i = 0; i < 8; i++) {
      const s = scheduleStatus(p, sessions, new Date(2026, 11, 10 + i, 18));
      if (s.kind !== 'next') throw new Error(`expected next, got ${s.kind}`);
      seen.push(s.workout.id);
      sessions.push(done(s.workout.id, new Date(2026, 11, 10 + i, 9)));
    }
    expect(seen.join('')).toBe('abacabac');
  });

  it('says when today is done and what comes next', () => {
    const s = scheduleStatus(rotation, [done('a', new Date(2026, 11, 2, 9))], wed);
    expect(s.kind).toBe('done');
    if (s.kind === 'done') expect(s.next?.workout.id).toBe('b');
  });

  it('matches older sessions by workout name', () => {
    const old: Session = { id: 'o', date: new Date(2026, 11, 1, 9).toISOString(), workoutName: 'Strength A', status: 'done', entries: [] };
    const s = scheduleStatus(rotation, [old], wed);
    expect(s.kind === 'next' && s.workout.id).toBe('b');
  });
});

describe('schedule in plans', () => {
  it('summarises in plain words', () => {
    expect(scheduleSummary(weekdays)).toBe('Wed: Strength A · Sat: Strength B');
    expect(scheduleSummary(rotation)).toBe('Rotation: Strength A → Strength B');
  });

  it('reads and writes schedules by workout name in JSON', () => {
    const json = planToObject(weekdays);
    expect(json.schedule).toEqual({ weekdays: { wed: 'Strength A', sat: 'Strength B' } });
    const r = parsePlan({ ...json, schedule: { weekdays: { Wednesday: 'strength a', sat: 'Strength B' } } });
    if (!r.ok) throw new Error(r.errors.join(', '));
    expect(r.plan.schedule).toEqual({ type: 'weekdays', days: { wed: r.plan.workouts[0].id, sat: r.plan.workouts[1].id } });
    const rot = parsePlan({ ...json, schedule: { rotation: ['Strength B', 'Strength A'] } });
    if (!rot.ok) throw new Error('expected ok');
    expect(rot.plan.schedule?.type).toBe('rotation');
  });

  it('rejects unknown workouts and days with clear messages', () => {
    const r = parsePlan({ ...planToObject(base), schedule: { weekdays: { wed: 'Leg day', funday: 'Strength A' } } });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toContain('Schedule: wed names "Leg day", which isn\'t a workout in this plan.');
  });

  it('removing a workout cleans up the schedule', () => {
    const p = removeWorkout(weekdays, 'a');
    expect(p.schedule).toEqual({ type: 'weekdays', days: { sat: 'b' } });
    expect(removeWorkout(removeWorkout(rotation, 'a'), 'b').schedule).toBe(undefined);
  });

  it('flags an empty schedule when saving', () => {
    expect(validatePlan(setSchedule(base, { type: 'rotation', order: [] }))).toContain(
      'Schedule: add at least one workout to the rotation, or choose "No schedule".',
    );
    expect(validatePlan(weekdays)).toEqual([]);
  });
});

describe('two active plans', () => {
  const copy: Plan = { ...rotation, id: 'copy' };
  const from = (planId: string, workoutId: string, at: Date): Session => ({ ...done(workoutId, at), planId });

  it('moves a rotation on only with its own workouts, even when the plans share workout ids', () => {
    const sessions = [from('copy', 'a', new Date(2026, 11, 1, 9))];
    expect(scheduleStatus(rotation, sessions, wed)).toEqual({ kind: 'next', workout: base.workouts[0] });
    expect(scheduleStatus(copy, sessions, wed)).toEqual({ kind: 'next', workout: base.workouts[1] });
  });

  it('counts older workouts with no plan noted for every plan', () => {
    const old = done('a', new Date(2026, 11, 1, 9));
    expect(sessionsForPlan(rotation, [old, from('copy', 'b', wed)])).toEqual([old]);
    expect(scheduleStatus(copy, [old], wed)).toEqual({ kind: 'next', workout: base.workouts[1] });
  });

  it("finds a workout's plan by its plan id, else by its workout", () => {
    expect(planOfSession(from('copy', 'a', wed), [rotation, copy])?.id).toBe('copy');
    expect(planOfSession(done('b', wed), [weekdays, copy])?.id).toBe(weekdays.id);
    expect(planOfSession({ ...done('zz', wed), workoutName: 'Nope' }, [rotation])).toBe(undefined);
  });
});
