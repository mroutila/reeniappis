export type Unit = 'kg' | 'lb';
export type ProgressionMode = 'any' | 'all';
export type Theme = 'system' | 'light' | 'dark';

export interface Exercise {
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
