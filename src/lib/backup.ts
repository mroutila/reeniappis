import { migrateData } from './migrate.ts';
import { MAX_ACTIVE } from './plans.ts';
import { MAX_ITEMS, normalizeMealPlan, parseItems, SLOTS } from './meals.ts';
import type { MealLog, MealPlan, Override, Plan, Session, Settings, WeightEntry } from './types.ts';

/** Everything the app stores, in one file. Version bumps when the shape changes. */
export interface Backup {
  app: 'reeniappi';
  /** 1 = before exercise ids, 2 = one plan, 3 = all plans, 4 = body weight (all upgraded on import), 5 = meal plans. */
  version: 6;
  exportedAt: string;
  plans: Plan[];
  weights: WeightEntry[];
  mealPlans: MealPlan[];
  mealLogs: MealLog[];
  sessions: Session[];
  overrides: Override[];
  settings: Settings;
}

/** What a backup is made from: everything the app stores. */
export interface BackupInput {
  plans: Plan[];
  sessions: Session[];
  overrides: Override[];
  settings: Settings;
  weights?: WeightEntry[];
  mealPlans?: MealPlan[];
  mealLogs?: MealLog[];
}

export type BackupResult = { ok: true; backup: Backup } | { ok: false; error: string };

export function makeBackup(
  data: BackupInput,
  now: Date = new Date(),
): Backup {
  return {
    app: 'reeniappi',
    version: 6,
    exportedAt: now.toISOString(),
    plans: data.plans,
    weights: data.weights ?? [],
    mealPlans: data.mealPlans ?? [],
    mealLogs: data.mealLogs ?? [],
    sessions: data.sessions,
    overrides: data.overrides,
    settings: data.settings,
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function validSet(v: unknown): boolean {
  return isObj(v) && isNum(v.weight) && (v.reps === null || isNum(v.reps)) && typeof v.done === 'boolean';
}

function validSession(v: unknown): boolean {
  return (
    isObj(v) &&
    typeof v.id === 'string' &&
    typeof v.date === 'string' &&
    !Number.isNaN(Date.parse(v.date)) &&
    typeof v.workoutName === 'string' &&
    (v.status === 'done' || v.status === 'draft') &&
    Array.isArray(v.entries) &&
    v.entries.every((e) => isObj(e) && typeof e.exercise === 'string' && Array.isArray(e.sets) && e.sets.every(validSet))
  );
}

function validPlan(v: unknown): boolean {
  return (
    isObj(v) &&
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    (v.unit === 'kg' || v.unit === 'lb') &&
    Array.isArray(v.workouts) &&
    v.workouts.every(
      (w) =>
        isObj(w) &&
        typeof w.name === 'string' &&
        Array.isArray(w.exercises) &&
        w.exercises.every(
          (x) =>
            isObj(x) &&
            typeof x.name === 'string' &&
            isNum(x.sets) &&
            isNum(x.repMin) &&
            isNum(x.repMax) &&
            isNum(x.increment) &&
            isNum(x.start),
        ),
    )
  );
}


/** Today's changes on a meal tick (R3): damaged amounts or extra foods are dropped, the tick is kept. */
function cleanDayChanges(l: MealLog): MealLog {
  const { changes, extras, ...rest } = l as MealLog & { changes?: unknown; extras?: unknown };
  const out: MealLog = rest;
  if (isObj(changes)) {
    const ok = Object.entries(changes).filter(([k, v]) => /^\d+$/.test(k) && isNum(v) && v >= 0);
    if (ok.length) out.changes = Object.fromEntries(ok) as Record<string, number>;
  }
  if (Array.isArray(extras)) {
    const errors: string[] = [];
    const items = parseItems(extras.slice(0, MAX_ITEMS), 'Extra', errors);
    if (items.length && errors.length === 0) out.extras = items;
  }
  return out;
}
function validMealPlan(v: unknown): boolean {
  if (!isObj(v) || typeof v.id !== 'string' || typeof v.name !== 'string' || typeof v.importedAt !== 'string' || !isObj(v.meals)) return false;
  const slotKeys = SLOTS.map((x) => x.key as string);
  const validItems = (items: unknown) => Array.isArray(items) && items.every((it) => isObj(it) && typeof it.name === 'string');
  // Current meals have options; meal plans from before alternatives have items on the meal.
  return Object.entries(v.meals).every(
    ([k, m]) =>
      slotKeys.includes(k) &&
      isObj(m) &&
      (Array.isArray(m.options) ? m.options.length > 0 && m.options.every((o) => isObj(o) && validItems(o.items)) : validItems(m.items)),
  );
}

function validSchedule(v: unknown): boolean {
  if (!isObj(v)) return false;
  if (v.type === 'rotation') return Array.isArray(v.order) && v.order.every((x) => typeof x === 'string');
  if (v.type === 'weekdays') return isObj(v.days) && Object.values(v.days).every((x) => typeof x === 'string');
  return false;
}

/** Check a backup file before anything is replaced. Never trusts the file's shape. */
export function parseBackup(text: string): BackupResult {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return { ok: false, error: "This file isn't valid JSON." };
  }
  if (!isObj(v) || v.app !== 'reeniappi') {
    return { ok: false, error: "This isn't a Reeniäppi backup. To load a training plan, use the Plan tab." };
  }
  if (v.version !== 1 && v.version !== 2 && v.version !== 3 && v.version !== 4 && v.version !== 5 && v.version !== 6) {
    return { ok: false, error: `This backup is from a newer version of the app (format ${String(v.version)}).` };
  }
  // Formats 1–2 hold one plan; format 3 holds all of them.
  const rawPlans: unknown[] = isNum(v.version) && v.version >= 3 ? (Array.isArray(v.plans) ? v.plans : [null]) : v.plan == null ? [] : [v.plan];
  if (!rawPlans.every(validPlan)) return { ok: false, error: 'A plan in this backup is damaged.' };
  if (!Array.isArray(v.sessions) || !v.sessions.every(validSession)) return { ok: false, error: 'The workouts in this backup are damaged.' };
  const overrides = Array.isArray(v.overrides)
    ? v.overrides.filter((o): o is Override => isObj(o) && typeof o.exercise === 'string' && isNum(o.weight) && typeof o.setAt === 'string')
    : [];
  const s = isObj(v.settings) ? v.settings : {};
  const settings: Settings = {
    id: 'settings',
    unit: s.unit === 'lb' ? 'lb' : 'kg',
    progressionMode: s.progressionMode === 'all' ? 'all' : 'any',
    theme: s.theme === 'light' || s.theme === 'dark' ? s.theme : 'system',
    ...(typeof s.lastBackupAt === 'string' ? { lastBackupAt: s.lastBackupAt } : {}),
    ...(typeof s.backupReminderDays === 'number' && REMINDER_OPTIONS.some((o) => o.days === s.backupReminderDays)
      ? { backupReminderDays: s.backupReminderDays }
      : {}),
  };
  // Older formats lack ids and types: migrateData fills them in and leaves current data alone.
  const plans = rawPlans as Plan[];
  // A damaged schedule is dropped rather than rejecting the whole backup.
  for (const p of plans) if (p.schedule !== undefined && !validSchedule(p.schedule)) delete p.schedule;
  const m = migrateData({ plans, sessions: v.sessions as Session[], overrides });
  // Format 6 keeps a list of active plans; older backups had one.
  const rawIds: unknown[] = Array.isArray(s.activePlanIds) ? s.activePlanIds : typeof s.activePlanId === 'string' ? [s.activePlanId] : [];
  const activeIds = [...new Set(rawIds.filter((id): id is string => typeof id === 'string' && m.plans.some((p) => p.id === id)))].slice(0, MAX_ACTIVE);
  if (activeIds.length) settings.activePlanIds = activeIds;
  // A plan id on a workout that names no plan in the backup is dropped; the workout still counts by its workout.
  for (const x of m.sessions) if (x.planId !== undefined && (typeof x.planId !== 'string' || !m.plans.some((p) => p.id === x.planId))) delete x.planId;
  // Body weight arrived in format 4; damaged readings are skipped rather than rejecting the backup.
  const weights: WeightEntry[] = Array.isArray(v.weights)
    ? v.weights.filter(
        (w): w is WeightEntry =>
          isObj(w) && typeof w.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(w.date) && isNum(w.weight) && w.weight > 0 && (w.unit === 'kg' || w.unit === 'lb'),
      )
    : [];
  // Meal plans arrived in format 5. A damaged meal plan rejects the backup; damaged ticks are skipped.
  const mealPlans = Array.isArray(v.mealPlans) ? v.mealPlans : [];
  if (!mealPlans.every(validMealPlan)) return { ok: false, error: 'A meal plan in this backup is damaged.' };
  const slotKeys = SLOTS.map((x) => x.key as string);
  const mealLogs: MealLog[] = Array.isArray(v.mealLogs)
    ? v.mealLogs.filter(
        (l): l is MealLog =>
          isObj(l) && typeof l.id === 'string' && typeof l.date === 'string' && typeof l.slot === 'string' && slotKeys.includes(l.slot) && typeof l.eaten === 'boolean',
      )
      // A bad option index falls back to the first option.
      .map((l) => (l.option === undefined || (Number.isInteger(l.option) && l.option >= 0) ? l : { ...l, option: undefined }))
      .map(cleanDayChanges)
    : [];
  if (typeof s.activeMealPlanId === 'string' && (mealPlans as MealPlan[]).some((p) => p.id === s.activeMealPlanId)) {
    settings.activeMealPlanId = s.activeMealPlanId;
  }
  return {
    ok: true,
    backup: {
      app: 'reeniappi',
      version: 6,
      exportedAt: typeof v.exportedAt === 'string' ? v.exportedAt : '',
      plans: m.plans,
      weights,
      mealPlans: (mealPlans as MealPlan[]).map(normalizeMealPlan),
      mealLogs,
      sessions: m.sessions,
      overrides: m.overrides,
      settings,
    },
  };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

const DAY = 864e5;
export const DEFAULT_REMINDER_DAYS = 7;
export const SNOOZE_DAYS = 3;
export const REMINDER_OPTIONS: { days: number; label: string }[] = [
  { days: 7, label: 'Every week' },
  { days: 14, label: 'Every 2 weeks' },
  { days: 30, label: 'Every month' },
  { days: 0, label: 'Never' },
];

export type BackupDue = { due: false } | { due: true; message: string };

/**
 * Should the app suggest a backup? Only when there's something new to lose: workouts logged
 * since the last backup (or ever, if there's none), and the reminder interval has passed.
 * Never-backed-up users are reminded after 3 workouts or once the first is a full interval old.
 */
export function backupDue(settings: Settings, sessions: Session[], now: Date = new Date()): BackupDue {
  const days = settings.backupReminderDays ?? DEFAULT_REMINDER_DAYS;
  if (days <= 0) return { due: false };
  if (settings.backupSnoozedUntil && now.getTime() < Date.parse(settings.backupSnoozedUntil)) return { due: false };
  const done = sessions.filter((s) => s.status === 'done');
  if (done.length === 0) return { due: false };
  const plural = (n: number) => `${n} workout${n === 1 ? '' : 's'}`;

  const last = settings.lastBackupAt;
  if (!last) {
    const first = Math.min(...done.map((s) => Date.parse(s.date)));
    if (done.length >= 3 || now.getTime() - first >= days * DAY) {
      return { due: true, message: `Your ${plural(done.length)} are only stored on this device. Save a backup copy.` };
    }
    return { due: false };
  }
  const since = done.filter((s) => s.date > last).length;
  const age = Math.floor((now.getTime() - Date.parse(last)) / DAY);
  if (since === 0 || age < days) return { due: false };
  return { due: true, message: `Last backup was ${age} days ago, and you've logged ${plural(since)} since.` };
}

/** The backup file's contents, stamped with the time it's made. */
export function backupJson(
  data: BackupInput,
  now: Date = new Date(),
): string {
  const at = now.toISOString();
  return JSON.stringify(makeBackup({ ...data, settings: { ...data.settings, lastBackupAt: at } }, now), null, 2);
}

/** "reeniappi-backup-2026-12-05.json", using the local date. */
export function backupFileName(now: Date = new Date()): string {
  return `reeniappi-backup-${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}.json`;
}

/** Start a browser download of text as a file. Shared by plan, backup and calendar export. */
export function downloadText(text: string, fileName: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
