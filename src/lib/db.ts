import Dexie, { type Table, type Transaction } from 'dexie';
import type { Backup } from './backup.ts';
import { migrateData } from './migrate.ts';
import { normalizeMealPlan } from './meals.ts';
import { activeMealAfterDelete } from './mealPlanEdit.ts';
import { activeAfterDelete, activePlans, migrateSettings, storedActiveIds } from './plans.ts';
import { finishedDate } from './session.ts';
import type { MealLog, MealPlan, Override, Plan, Session, Settings, WeightEntry } from './types.ts';

// Typed with an intersection rather than class fields, so bundlers can't
// overwrite Dexie's table properties with undefined class-field initialisers.
export type DB = Dexie & {
  plans: Table<Plan, string>;
  sessions: Table<Session, string>;
  overrides: Table<Override, string>;
  settings: Table<Settings, string>;
  weights: Table<WeightEntry, string>;
  mealPlans: Table<MealPlan, string>;
  mealLogs: Table<MealLog, string>;
};

export const db = new Dexie('reeniappi') as DB;
const SCHEMA = {
  plans: 'id, importedAt',
  sessions: 'id, date, status',
  overrides: 'exercise',
  settings: 'id',
};
db.version(1).stores(SCHEMA);
// Version 2: stable exercise ids (history follows renames). Version 3: exercise types.
// Same tables each time; migrateData fills in whatever is missing and leaves the rest alone.
const upgrade = async (tx: Transaction) => {
  const m = migrateData({
    plans: await tx.table('plans').toArray(),
    sessions: await tx.table('sessions').toArray(),
    overrides: await tx.table('overrides').toArray(),
  });
  await tx.table('plans').bulkPut(m.plans);
  await tx.table('sessions').bulkPut(m.sessions);
  await tx.table('overrides').clear();
  await tx.table('overrides').bulkPut(m.overrides);
};
db.version(2).stores(SCHEMA).upgrade(upgrade);
db.version(3).stores(SCHEMA).upgrade(upgrade);
// Version 4: body weight log, one reading per local day.
db.version(4).stores({ ...SCHEMA, weights: 'date' });
// Version 5: meal plans and which meals were eaten each day.
db.version(5).stores({ ...SCHEMA, weights: 'date', mealPlans: 'id, importedAt', mealLogs: 'id, date' });
// Version 6: meals can have alternatives; older meal plans get their foods as a single option.
db.version(6)
  .stores({ ...SCHEMA, weights: 'date', mealPlans: 'id, importedAt', mealLogs: 'id, date' })
  .upgrade(async (tx) => {
    const plans = (await tx.table('mealPlans').toArray()) as MealPlan[];
    await tx.table('mealPlans').bulkPut(plans.map(normalizeMealPlan));
  });

export const DEFAULT_SETTINGS: Settings = { id: 'settings', unit: 'kg', progressionMode: 'any', theme: 'system' };

export interface Data {
  /** The first active plan. */
  plan: Plan | null;
  /** The active plans (at most two), in Plan tab order. */
  activePlans: Plan[];
  /** Every saved plan. */
  plans: Plan[];
  /** Body weight readings, any order. */
  weights: WeightEntry[];
  /** The active meal plan (what the Food tab follows). */
  mealPlan: MealPlan | null;
  mealPlans: MealPlan[];
  mealLogs: MealLog[];
  sessions: Session[];
  overrides: Override[];
  settings: Settings;
}

export async function loadAll(): Promise<Data> {
  const [plans, sessions, overrides, settings, weights, mealPlans, mealLogs] = await Promise.all([
    db.plans.toArray(),
    db.sessions.toArray(),
    db.overrides.toArray(),
    db.settings.get('settings'),
    db.weights.toArray(),
    db.mealPlans.toArray(),
    db.mealLogs.toArray(),
  ]);
  const s = migrateSettings(settings ?? DEFAULT_SETTINGS);
  const newestMeal = [...mealPlans].sort((a, b) => (a.importedAt < b.importedAt ? 1 : -1))[0] ?? null;
  const mealPlan = mealPlans.find((m) => m.id === s.activeMealPlanId) ?? newestMeal;
  const active = activePlans(plans, storedActiveIds(s));
  return { plan: active[0] ?? null, activePlans: active, plans, sessions, overrides, settings: s, weights, mealPlan, mealPlans, mealLogs };
}

/** Add or update a plan. With `activate`, it becomes the plan Train uses. History is shared by all plans. */
export async function savePlan(plan: Plan, activate = true): Promise<void> {
  await db.transaction('rw', db.plans, db.settings, async () => {
    await db.plans.put(plan);
    if (activate) {
      const s = migrateSettings((await db.settings.get('settings')) ?? DEFAULT_SETTINGS);
      await db.settings.put({ ...s, unit: plan.unit, activePlanIds: [plan.id] });
    }
  });
}

/** Set the active plans (at most two). The unit setting follows the first. */
export async function setActivePlans(ids: string[]): Promise<void> {
  await db.transaction('rw', db.plans, db.settings, async () => {
    const plans = await db.plans.toArray();
    const active = activePlans(plans, ids);
    const s = migrateSettings((await db.settings.get('settings')) ?? DEFAULT_SETTINGS);
    await db.settings.put({ ...s, activePlanIds: active.map((p) => p.id), ...(active[0] ? { unit: active[0].unit } : {}) });
  });
}

/** Make this the only active plan. */
export async function setActivePlan(plan: Plan): Promise<void> {
  const s = migrateSettings((await db.settings.get('settings')) ?? DEFAULT_SETTINGS);
  await db.settings.put({ ...s, unit: plan.unit, activePlanIds: [plan.id] });
}

/** Delete a plan (workout history stays). Other active plans stay; if none is left, the newest remaining plan takes over. */
export async function deletePlan(id: string): Promise<void> {
  await db.transaction('rw', db.plans, db.settings, async () => {
    const plans = await db.plans.toArray();
    const s = migrateSettings((await db.settings.get('settings')) ?? DEFAULT_SETTINGS);
    const next = activeAfterDelete(plans, id, storedActiveIds(s));
    await db.plans.delete(id);
    const first = plans.find((p) => p.id === next[0]);
    const { activePlanIds: _old, ...rest } = s;
    await db.settings.put(first ? { ...rest, activePlanIds: next, unit: first.unit } : rest);
  });
}

export const saveSession = (s: Session) => db.sessions.put(s);
export const deleteSession = (id: string) => db.sessions.delete(id);

/** Throw away a workout in progress, and the manual weights set for it (they were for this session only). */
export async function discardSession(s: Session): Promise<void> {
  await db.transaction('rw', db.sessions, db.overrides, async () => {
    await db.sessions.delete(s.id);
    await db.overrides.bulkDelete(s.entries.map((e) => e.exerciseId ?? e.exercise));
  });
}
export const saveOverride = (o: Override) => db.overrides.put(o);
export const saveSettings = (s: Settings) => db.settings.put(s);
/** Save a reading; a second one on the same day replaces the first. */
export const saveWeight = (w: WeightEntry) => db.weights.put(w);
export const deleteWeight = (date: string) => db.weights.delete(date);

/** Add or update a meal plan; with `activate`, the Food tab follows it. */
export async function saveMealPlan(plan: MealPlan, activate = true): Promise<void> {
  await db.transaction('rw', db.mealPlans, db.settings, async () => {
    await db.mealPlans.put(plan);
    if (activate) {
      const s = (await db.settings.get('settings')) ?? DEFAULT_SETTINGS;
      await db.settings.put({ ...s, activeMealPlanId: plan.id });
    }
  });
}

export const saveMealLog = (log: MealLog) => db.mealLogs.put(log);

export async function setActiveMealPlan(id: string): Promise<void> {
  const s = (await db.settings.get('settings')) ?? DEFAULT_SETTINGS;
  await db.settings.put({ ...s, activeMealPlanId: id });
}

/** Delete a meal plan (ticked-off meals stay). If it was active, the newest remaining one takes over. */
export async function deleteMealPlan(id: string): Promise<void> {
  await db.transaction('rw', db.mealPlans, db.settings, async () => {
    const plans = await db.mealPlans.toArray();
    const s = (await db.settings.get('settings')) ?? DEFAULT_SETTINGS;
    const next = activeMealAfterDelete(plans, id, s.activeMealPlanId);
    await db.mealPlans.delete(id);
    const { activeMealPlanId: _old, ...rest } = s;
    await db.settings.put(next ? { ...rest, activeMealPlanId: next } : rest);
  });
}

/** Mark a draft done (dated now) and clear the overrides it used: they apply to one session only. */
export async function finishSession(s: Session): Promise<Session> {
  const done: Session = { ...s, status: 'done', date: finishedDate(s.date) };
  await db.transaction('rw', db.sessions, db.overrides, async () => {
    await db.sessions.put(done);
    await db.overrides.bulkDelete(s.entries.map((e) => e.exerciseId ?? e.exercise));
  });
  return done;
}

/** Replace everything on this device with a backup's contents. */
export async function restoreBackup(b: Backup): Promise<void> {
  await db.transaction('rw', [db.plans, db.sessions, db.overrides, db.settings, db.weights, db.mealPlans, db.mealLogs], async () => {
    await Promise.all([db.plans.clear(), db.sessions.clear(), db.overrides.clear(), db.settings.clear(), db.weights.clear(), db.mealPlans.clear(), db.mealLogs.clear()]);
    await db.plans.bulkPut(b.plans);
    await db.weights.bulkPut(b.weights);
    await db.mealPlans.bulkPut(b.mealPlans);
    await db.mealLogs.bulkPut(b.mealLogs);
    await db.sessions.bulkPut(b.sessions);
    await db.overrides.bulkPut(b.overrides);
    await db.settings.put(b.settings);
  });
}

export async function resetAll(): Promise<void> {
  await db.transaction('rw', [db.plans, db.sessions, db.overrides, db.settings, db.weights, db.mealPlans, db.mealLogs], async () => {
    await Promise.all([db.plans.clear(), db.sessions.clear(), db.overrides.clear(), db.settings.clear(), db.weights.clear(), db.mealPlans.clear(), db.mealLogs.clear()]);
  });
}

/** Ask the browser not to evict our data. Returns whether storage is persistent. */
export async function requestPersist(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
