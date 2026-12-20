import Dexie, { type Table, type Transaction } from 'dexie';
import type { Backup } from './backup.ts';
import { migrateData } from './migrate.ts';
import { activeAfterDelete, activePlan } from './plans.ts';
import { finishedDate } from './session.ts';
import type { Override, Plan, Session, Settings, WeightEntry } from './types.ts';

// Typed with an intersection rather than class fields, so bundlers can't
// overwrite Dexie's table properties with undefined class-field initialisers.
export type DB = Dexie & {
  plans: Table<Plan, string>;
  sessions: Table<Session, string>;
  overrides: Table<Override, string>;
  settings: Table<Settings, string>;
  weights: Table<WeightEntry, string>;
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

export const DEFAULT_SETTINGS: Settings = { id: 'settings', unit: 'kg', progressionMode: 'any', theme: 'system' };

export interface Data {
  /** The active plan (what Train uses). */
  plan: Plan | null;
  /** Every saved plan. */
  plans: Plan[];
  /** Body weight readings, any order. */
  weights: WeightEntry[];
  sessions: Session[];
  overrides: Override[];
  settings: Settings;
}

export async function loadAll(): Promise<Data> {
  const [plans, sessions, overrides, settings, weights] = await Promise.all([
    db.plans.toArray(),
    db.sessions.toArray(),
    db.overrides.toArray(),
    db.settings.get('settings'),
    db.weights.toArray(),
  ]);
  const s = settings ?? DEFAULT_SETTINGS;
  return { plan: activePlan(plans, s.activePlanId), plans, sessions, overrides, settings: s, weights };
}

/** Add or update a plan. With `activate`, it becomes the plan Train uses. History is shared by all plans. */
export async function savePlan(plan: Plan, activate = true): Promise<void> {
  await db.transaction('rw', db.plans, db.settings, async () => {
    await db.plans.put(plan);
    if (activate) {
      const s = (await db.settings.get('settings')) ?? DEFAULT_SETTINGS;
      await db.settings.put({ ...s, unit: plan.unit, activePlanId: plan.id });
    }
  });
}

export async function setActivePlan(plan: Plan): Promise<void> {
  const s = (await db.settings.get('settings')) ?? DEFAULT_SETTINGS;
  await db.settings.put({ ...s, unit: plan.unit, activePlanId: plan.id });
}

/** Delete a plan (workout history stays). If it was active, the newest remaining plan takes over. */
export async function deletePlan(id: string): Promise<void> {
  await db.transaction('rw', db.plans, db.settings, async () => {
    const plans = await db.plans.toArray();
    const s = (await db.settings.get('settings')) ?? DEFAULT_SETTINGS;
    const next = activeAfterDelete(plans, id, s.activePlanId);
    await db.plans.delete(id);
    const nextPlan = plans.find((p) => p.id === next);
    const { activePlanId: _old, ...rest } = s;
    await db.settings.put(nextPlan ? { ...rest, activePlanId: nextPlan.id, unit: nextPlan.unit } : rest);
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
  await db.transaction('rw', [db.plans, db.sessions, db.overrides, db.settings, db.weights], async () => {
    await Promise.all([db.plans.clear(), db.sessions.clear(), db.overrides.clear(), db.settings.clear(), db.weights.clear()]);
    await db.plans.bulkPut(b.plans);
    await db.weights.bulkPut(b.weights);
    await db.sessions.bulkPut(b.sessions);
    await db.overrides.bulkPut(b.overrides);
    await db.settings.put(b.settings);
  });
}

export async function resetAll(): Promise<void> {
  await db.transaction('rw', [db.plans, db.sessions, db.overrides, db.settings, db.weights], async () => {
    await Promise.all([db.plans.clear(), db.sessions.clear(), db.overrides.clear(), db.settings.clear(), db.weights.clear()]);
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
