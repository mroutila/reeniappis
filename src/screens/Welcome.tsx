import { useState } from 'preact/hooks';
import { HowTo } from '../components/HowTo.tsx';
import { InstallCard } from '../components/InstallCard.tsx';
import { RestoreBackup } from '../components/RestoreBackup.tsx';
import type { Data } from '../lib/db.ts';
import { savePlan } from '../lib/db.ts';
import { parsePlan } from '../lib/plan.ts';
import { knownExercises, knownIdMap } from '../lib/planEdit.ts';
import { samplePlan } from '../lib/samplePlan.ts';

interface Props {
  data: Data;
  reload: () => Promise<unknown>;
  onCreate: () => void;
  onImport: () => void;
}

/** First launch, or no plan yet: how the app works, how to start, and restoring a backup. */
export function Welcome({ data, reload, onCreate, onImport }: Props) {
  const [error, setError] = useState('');
  const workouts = data.sessions.filter((s) => s.status === 'done').length;
  const firstTime = workouts === 0 && data.plans.length === 0;

  const trySample = async () => {
    const r = parsePlan(samplePlan, new Date(), knownIdMap(knownExercises(data.plans, data.sessions)));
    if (!r.ok) {
      setError(r.errors.join(' '));
      return;
    }
    await savePlan(r.plan, true);
    await reload();
  };

  return (
    <section class="welcome">
      <h2 class="h">{firstTime ? 'Welcome to Reeniäppi' : 'No plan yet'}</h2>
      <p class="lead-text">
        {firstTime
          ? 'Log your workouts against your own plan. The app suggests your next weight and shows your progress.'
          : 'Your workout history is safe. Create or import a plan to keep training.'}
      </p>

      {firstTime && <InstallCard variant="welcome" />}

      <div class="start-buttons">
        <button type="button" class="btn big" onClick={onCreate}>
          Create a plan
        </button>
        <div class="row">
          <button type="button" class="btn ghost" onClick={onImport}>
            Import a plan (JSON)
          </button>
          <button type="button" class="btn ghost" onClick={trySample}>
            Try the sample plan
          </button>
        </div>
        {error && <p class="errors">{error}</p>}
      </div>

      {firstTime && (
        <article class="card returning">
          <h3>Not your first time opening this app?</h3>
          <p class="muted">
            New phone, reinstalled, or moved from the browser to the home-screen app? Restore your plans and workouts from a
            backup file.
          </p>
          <RestoreBackup currentWorkouts={0} currentPlans={0} onRestored={reload} label="Import backup…" primary />
        </article>
      )}

      <article class="card">
        <h3>How to use</h3>
        <HowTo />
      </article>
    </section>
  );
}
