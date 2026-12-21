import { describe, expect, it } from 'vitest';
import { backupDue, backupFileName, backupJson, makeBackup, parseBackup } from './backup.ts';
import type { Plan, Session, Settings } from './types.ts';

const plan: Plan = {
  id: 'p1', name: 'Test', unit: 'kg', importedAt: '2026-12-01T00:00:00.000Z',
  workouts: [{ id: 'wa', name: 'Day A', exercises: [{ id: 'bench', name: 'Bench press', kind: 'weight', sets: 3, repMin: 8, repMax: 10, increment: 2.5, start: 40 }] }],
};
const sessions: Session[] = [{
  id: 's1', date: '2026-12-02T10:00:00.000Z', workoutName: 'Day A', status: 'done',
  entries: [{ exerciseId: 'bench', exercise: 'Bench press', sets: [{ weight: 40, reps: 10, done: true }, { weight: 40, reps: null, done: false }] }],
}];
const settings: Settings = { id: 'settings', unit: 'kg', progressionMode: 'any', theme: 'dark' };

describe('backup', () => {
  it('round-trips everything', () => {
    const b = makeBackup({ plans: [plan], sessions, overrides: [{ exercise: 'bench', weight: 35, setAt: '2026-12-03T00:00:00.000Z' }], settings });
    const r = parseBackup(JSON.stringify(b));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.plans).toEqual([plan]);
    expect(r.backup.sessions).toEqual(sessions);
    expect(r.backup.overrides).toHaveLength(1);
    expect(r.backup.settings).toEqual(settings);
  });

  it('upgrades a format-2 backup (one plan) and keeps the active plan of format 3', () => {
    const v2 = { app: 'reeniappi', version: 2, exportedAt: '', plan, sessions, overrides: [], settings };
    const r2 = parseBackup(JSON.stringify(v2));
    expect(r2.ok && r2.backup.plans.length).toBe(1);
    const other = { ...plan, id: 'p2', name: 'January' };
    const v3 = makeBackup({ plans: [plan, other], sessions, overrides: [], settings: { ...settings, activePlanId: 'p2' } });
    const r3 = parseBackup(JSON.stringify(v3));
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;
    expect(r3.backup.plans.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(r3.backup.settings.activePlanIds).toEqual(['p2']);
    const stale = parseBackup(JSON.stringify({ ...v3, settings: { ...settings, activePlanId: 'gone' } }));
    expect(stale.ok && stale.backup.settings.activePlanIds).toBe(undefined);
  });

  it('round-trips body weight and skips damaged readings', () => {
    const weights = [{ date: '2026-12-01', weight: 80.2, unit: 'kg' as const }];
    const r = parseBackup(JSON.stringify(makeBackup({ plans: [plan], sessions, overrides: [], settings, weights })));
    expect(r.ok && r.backup.weights).toEqual(weights);
    const bad = { ...makeBackup({ plans: [plan], sessions, overrides: [], settings }), weights: [...weights, { date: 'x', weight: 80, unit: 'kg' }, { date: '2026-12-02', weight: -1, unit: 'kg' }] };
    const rb = parseBackup(JSON.stringify(bad));
    expect(rb.ok && rb.backup.weights).toEqual(weights);
    const old = parseBackup(JSON.stringify({ ...makeBackup({ plans: [plan], sessions, overrides: [], settings }), version: 3, weights: undefined }));
    expect(old.ok && old.backup.weights).toEqual([]);
  });

  it('round-trips meal plans and ticks, and keeps the active meal plan', () => {
    const mealPlan = { id: 'm1', name: 'Meals', importedAt: '2026-12-20T00:00:00.000Z', meals: { breakfast: { options: [{ name: 'Oats', items: [{ name: 'Oats', amount: 80, unit: 'g', kcal: 300 }] }] } } };
    const mealLogs = [{ id: '2026-12-20:breakfast', date: '2026-12-20', slot: 'breakfast' as const, eaten: true, option: 0 }];
    const b = makeBackup({ plans: [plan], sessions, overrides: [], settings: { ...settings, activeMealPlanId: 'm1' }, mealPlans: [mealPlan], mealLogs });
    const r = parseBackup(JSON.stringify(b));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.mealPlans).toEqual([mealPlan]);
    expect(r.backup.mealLogs).toEqual(mealLogs);
    expect(r.backup.settings.activeMealPlanId).toBe('m1');
    const damaged = parseBackup(JSON.stringify({ ...b, mealPlans: [{ ...mealPlan, meals: { brunch: { items: [] } } }] }));
    expect(damaged.ok).toBe(false);
    const legacy = parseBackup(JSON.stringify({ ...b, mealPlans: [{ ...mealPlan, meals: { breakfast: { items: [{ name: 'Oats' }] } } }] }));
    expect(legacy.ok && legacy.backup.mealPlans[0].meals.breakfast).toEqual({ options: [{ items: [{ name: 'Oats' }] }] });
    const older = parseBackup(JSON.stringify({ ...b, version: 4, mealPlans: undefined, mealLogs: undefined }));
    expect(older.ok && older.backup.mealPlans).toEqual([]);
  });

  it('keeps a day’s changed amounts and extra foods, and drops damaged ones', () => {
    const day = { id: '2026-12-20:breakfast', date: '2026-12-20', slot: 'breakfast' as const, eaten: true };
    const good = { ...day, changes: { '0': 90 }, extras: [{ name: 'Banana', amount: 1, unit: 'pcs', kcal: 100 }] };
    const b = makeBackup({ plans: [plan], sessions, overrides: [], settings, mealPlans: [], mealLogs: [good] });
    const r = parseBackup(JSON.stringify(b));
    expect(r.ok && r.backup.mealLogs).toEqual([good]);
    const bad = parseBackup(JSON.stringify({ ...b, mealLogs: [{ ...day, changes: { x: 1, '1': -5 }, extras: [{ kcal: 'lots' }] }] }));
    expect(bad.ok && bad.backup.mealLogs).toEqual([day]);
  });

  it('accepts a backup with no plan', () => {
    const r = parseBackup(JSON.stringify(makeBackup({ plans: [], sessions: [], overrides: [], settings })));
    expect(r.ok).toBe(true);
  });

  it('rejects a training plan file with a helpful message', () => {
    const r = parseBackup(JSON.stringify({ name: 'My plan', workouts: [] }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/Plan tab/);
  });

  it('rejects damaged workouts and invalid JSON', () => {
    const bad = makeBackup({ plans: [plan], sessions, overrides: [], settings }) as unknown as { sessions: unknown[] };
    bad.sessions = [{ id: 'x', date: 'not a date', workoutName: 'A', status: 'done', entries: [] }];
    const r = parseBackup(JSON.stringify(bad));
    expect(r.ok).toBe(false);
    expect(parseBackup('{').ok).toBe(false);
  });

  it('upgrades a format-1 backup (no exercise ids)', () => {
    const v1 = {
      app: 'reeniappi', version: 1, exportedAt: '2026-12-04T00:00:00.000Z',
      plan: { id: 'p1', name: 'Old', unit: 'kg', importedAt: '2026-12-01T00:00:00.000Z',
        workouts: [{ name: 'Day A', exercises: [{ name: 'Bench press', sets: 3, repMin: 8, repMax: 10, increment: 2.5, start: 40 }] }] },
      sessions: [{ id: 's1', date: '2026-12-02T10:00:00.000Z', workoutName: 'Day A', status: 'done',
        entries: [{ exercise: 'Bench press', sets: [{ weight: 40, reps: 10, done: true }] }] }],
      overrides: [{ exercise: 'Bench press', weight: 35, setAt: '2026-12-03T00:00:00.000Z' }],
      settings: { id: 'settings', unit: 'kg', progressionMode: 'any' },
    };
    const r = parseBackup(JSON.stringify(v1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const id = r.backup.plans[0]?.workouts[0].exercises[0].id;
    expect(typeof id).toBe('string');
    expect(r.backup.sessions[0].entries[0].exerciseId).toBe(id);
    expect(r.backup.overrides[0].exercise).toBe(id);
    expect(r.backup.version).toBe(6);
  });

  it('rejects a newer format version', () => {
    const r = parseBackup(JSON.stringify({ ...makeBackup({ plans: [plan], sessions, overrides: [], settings }), version: 7 }));
    expect(r.ok).toBe(false);
  });

  it('names the file with the local date', () => {
    expect(backupFileName(new Date(2026, 11, 5, 9, 0))).toBe('reeniappi-backup-2026-12-05.json');
  });
});

describe('backup reminder', () => {
  const day = (d: number, h = 12) => new Date(2026, 11, d, h).toISOString();
  const workout = (date: string): Session => ({ id: date, date, workoutName: 'A', status: 'done', entries: [] });
  const base: Settings = { id: 'settings', unit: 'kg', progressionMode: 'any' };
  const now = new Date(2026, 11, 20, 12);

  it('stays quiet with nothing logged', () => {
    expect(backupDue(base, [], now).due).toBe(false);
  });

  it('reminds a never-backed-up user after 3 workouts or a week', () => {
    expect(backupDue(base, [workout(day(19)), workout(day(19, 18))], now).due).toBe(false);
    expect(backupDue(base, [workout(day(18)), workout(day(19)), workout(day(19, 18))], now).due).toBe(true);
    expect(backupDue(base, [workout(day(12))], now).due).toBe(true);
  });

  it('reminds when the last backup is older than the interval and there is something new', () => {
    const s = { ...base, lastBackupAt: day(10) };
    const r = backupDue(s, [workout(day(5)), workout(day(15)), workout(day(18))], now);
    expect(r.due).toBe(true);
    if (r.due) expect(r.message).toBe("Last backup was 10 days ago, and you've logged 2 workouts since.");
    expect(backupDue(s, [workout(day(5))], now).due).toBe(false);
    expect(backupDue({ ...s, lastBackupAt: day(16) }, [workout(day(18))], now).due).toBe(false);
  });

  it('respects the chosen interval, "never" and "later"', () => {
    const s = { ...base, lastBackupAt: day(10) };
    const sessions = [workout(day(15))];
    expect(backupDue({ ...s, backupReminderDays: 14 }, sessions, now).due).toBe(false);
    expect(backupDue({ ...s, backupReminderDays: 0 }, sessions, now).due).toBe(false);
    expect(backupDue({ ...s, backupSnoozedUntil: day(21) }, sessions, now).due).toBe(false);
    expect(backupDue({ ...s, backupSnoozedUntil: day(19) }, sessions, now).due).toBe(true);
  });

  it('stamps the backup with its own time', () => {
    const text = backupJson({ plans: [], sessions: [], overrides: [], settings: base }, now);
    expect(JSON.parse(text).settings.lastBackupAt).toBe(now.toISOString());
  });
});

describe('two active plans (format 6)', () => {
  it('keeps the active plans and the plan on each workout, and upgrades the single active plan', () => {
    const p1 = { id: 'p1', name: 'Strength', unit: 'kg' as const, importedAt: '2026-12-01T00:00:00.000Z', workouts: [{ id: 'wa', name: 'A', exercises: [] }] };
    const p2 = { ...p1, id: 'p2', name: 'Run', importedAt: '2026-12-02T00:00:00.000Z' };
    const base = { id: 'settings' as const, unit: 'kg' as const, progressionMode: 'any' as const };
    const sessions = [
      { id: 's1', date: '2026-12-03T10:00:00.000Z', planId: 'p2', workoutId: 'wa', workoutName: 'A', status: 'done' as const, entries: [] },
      { id: 's2', date: '2026-12-04T10:00:00.000Z', planId: 'gone', workoutId: 'wa', workoutName: 'A', status: 'done' as const, entries: [] },
    ];
    const b = makeBackup({ plans: [p1, p2], sessions, overrides: [], settings: { ...base, activePlanIds: ['p1', 'p2', 'gone'] } });
    expect(b.version).toBe(6);
    const r = parseBackup(JSON.stringify(b));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.settings.activePlanIds).toEqual(['p1', 'p2']);
    expect(r.backup.sessions.map((x) => x.planId)).toEqual(['p2', undefined]);
    const old = parseBackup(JSON.stringify({ ...b, version: 5, settings: { ...base, activePlanId: 'p2' } }));
    expect(old.ok && old.backup.settings.activePlanIds).toEqual(['p2']);
    expect(old.ok && 'activePlanId' in old.backup.settings).toBe(false);
  });
});
