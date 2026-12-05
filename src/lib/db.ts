import Dexie, { type Table, type Transaction } from 'dexie';
import type { Backup } from './backup.ts';
import { migrateData } from './migrate.ts';
import type { Override, Plan, Session, Settings } from './types.ts';

// Typed with an intersection rather than class fields, so bundlers can't
// overwrite Dexie's table properties with undefined class-field initialisers.
export type DB = Dexie & {
  plans: Table<Plan, string>;
  sessions: Table<Session, string>;
  overrides: Table<Override, string>;
  settings: Table<Settings, string>;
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

export const DEFAULT_SETTINGS: Settings = { id: 'settings', unit: 'kg', progressionMode: 'any', theme: 'system' };

export interface Data {
  plan: Plan | null;
  sessions: Session[];
  overrides: Override[];
  settings: Settings;
}

export async function loadAll(): Promise<Data> {
  const [plans, sessions, overrides, settings] = await Promise.all([
    db.plans.toArray(),
    db.sessions.toArray(),
    db.overrides.toArray(),
    db.settings.get('settings'),
  ]);
  plans.sort((a, b) => (a.importedAt < b.importedAt ? 1 : -1));
  return { plan: plans[0] ?? null, sessions, overrides, settings: settings ?? DEFAULT_SETTINGS };
}

/** Replace the current plan. History is kept; it links to exercises by name. */
export async function savePlan(plan: Plan): Promise<void> {
  await db.transaction('rw', db.plans, db.settings, async () => {
    await db.plans.clear();
    await db.plans.put(plan);
    const s = (await db.settings.get('settings')) ?? DEFAULT_SETTINGS;
    await db.settings.put({ ...s, unit: plan.unit });
  });
}

export const saveSession = (s: Session) => db.sessions.put(s);
export const deleteSession = (id: string) => db.sessions.delete(id);
export const saveOverride = (o: Override) => db.overrides.put(o);
export const saveSettings = (s: Settings) => db.settings.put(s);

/** Mark a draft done (dated now) and clear the overrides it used: they apply to one session only. */
export async function finishSession(s: Session): Promise<Session> {
  const done: Session = { ...s, status: 'done', date: new Date().toISOString() };
  await db.transaction('rw', db.sessions, db.overrides, async () => {
    await db.sessions.put(done);
    await db.overrides.bulkDelete(s.entries.map((e) => e.exerciseId ?? e.exercise));
  });
  return done;
}

/** Replace everything on this device with a backup's contents. */
export async function restoreBackup(b: Backup): Promise<void> {
  await db.transaction('rw', [db.plans, db.sessions, db.overrides, db.settings], async () => {
    await Promise.all([db.plans.clear(), db.sessions.clear(), db.overrides.clear(), db.settings.clear()]);
    if (b.plan) await db.plans.put(b.plan);
    await db.sessions.bulkPut(b.sessions);
    await db.overrides.bulkPut(b.overrides);
    await db.settings.put(b.settings);
  });
}

export async function resetAll(): Promise<void> {
  await db.transaction('rw', [db.plans, db.sessions, db.overrides, db.settings], async () => {
    await Promise.all([db.plans.clear(), db.sessions.clear(), db.overrides.clear(), db.settings.clear()]);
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
