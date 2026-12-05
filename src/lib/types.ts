export type Unit = 'kg' | 'lb';
export type ProgressionMode = 'any' | 'all';
export type Theme = 'system' | 'light' | 'dark';

export interface Exercise {
  /** Identity of the exercise. History follows it, so renaming keeps the charts. The same exercise in two workouts shares one id. */
  id: string;
  name: string;
  sets: number;
  repMin: number;
  repMax: number;
  /** Weight added when progression triggers. 0 = never increase automatically. */
  increment: number;
  /** First-session weight (added weight for bodyweight moves). */
  start: number;
}

export interface Workout {
  id: string;
  name: string;
  exercises: Exercise[];
}

export interface Plan {
  id: string;
  name: string;
  unit: Unit;
  importedAt: string;
  workouts: Workout[];
}

export interface SetLog {
  weight: number;
  reps: number | null;
  done: boolean;
}

export interface Entry {
  /** Links the entry to Exercise.id. Optional only for data from before ids existed; migration fills it. */
  exerciseId?: string;
  /** Exercise name at the time of logging. */
  exercise: string;
  sets: SetLog[];
}

export interface Session {
  id: string;
  /** ISO timestamp. Start time while a draft; finish time once done. */
  date: string;
  workoutName: string;
  status: 'draft' | 'done';
  entries: Entry[];
}

export interface Override {
  /** The exercise id (an exercise name in data from before ids existed). Kept as `exercise` so the stored key doesn't change. */
  exercise: string;
  weight: number;
  setAt: string;
}

export interface Settings {
  id: 'settings';
  unit: Unit;
  progressionMode: ProgressionMode;
  /** Optional so settings saved before this field existed still load. */
  theme?: Theme;
  /** When the last backup was exported (ISO). */
  lastBackupAt?: string;
}
