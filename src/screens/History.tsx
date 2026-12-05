import type { Data } from '../lib/db.ts';
import { isCompleted } from '../lib/progression.ts';
import { fmt } from '../lib/util.ts';

/** Read-only session list. Editing, deleting and charts arrive in M3. */
export function History({ data }: { data: Data }) {
  const done = data.sessions
    .filter((s) => s.status === 'done')
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const unit = data.settings.unit;

  if (done.length === 0) {
    return (
      <section class="empty">
        <h2>No workouts yet</h2>
        <p>Finished workouts show up here.</p>
      </section>
    );
  }

  return (
    <section>
      <h2 class="h">History</h2>
      <p class="muted">Charts and editing are coming next.</p>
      {done.map((s) => (
        <article class="card" key={s.id}>
          <div class="card-head">
            <h3>{s.workoutName}</h3>
            <span class="muted nowrap">
              {new Date(s.date).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}
            </span>
          </div>
          <ul class="history-list">
            {s.entries.map((e, i) => {
              const sets = e.sets.filter(isCompleted);
              if (sets.length === 0) return null;
              return (
                <li key={i}>
                  <span>{e.exercise}</span>
                  <span class="num">
                    {sets.map((x) => `${fmt(x.weight)}×${x.reps}`).join(', ')} <span class="muted">{unit}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </article>
      ))}
    </section>
  );
}
