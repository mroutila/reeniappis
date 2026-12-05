import { useState } from 'preact/hooks';
import { downloadText } from '../lib/backup.ts';
import type { Data } from '../lib/db.ts';
import { savePlan } from '../lib/db.ts';
import { parsePlan, planFileName, planToJson } from '../lib/plan.ts';
import { knownExercises, knownIdMap, newPlan } from '../lib/planEdit.ts';
import { samplePlan } from '../lib/samplePlan.ts';
import type { Plan } from '../lib/types.ts';
import { rangeLabel, weightLabel } from '../lib/kind.ts';
import { scheduleSummary } from '../lib/schedule.ts';
import { fmt } from '../lib/util.ts';
import { PlanEditor } from './PlanEditor.tsx';

export function PlanScreen({ data, reload }: { data: Data; reload: () => Promise<unknown> }) {
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [editing, setEditing] = useState<{ plan: Plan; isNew: boolean } | null>(null);
  const hasDraft = data.sessions.some((s) => s.status === 'draft');
  const { plan } = data;

  const doImport = async (input: unknown) => {
    setMsg('');
    // Names you've logged before keep their ids, so re-importing a plan keeps its charts.
    const r = parsePlan(input, new Date(), knownIdMap(knownExercises(plan, data.sessions)));
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors([]);
    await savePlan(r.plan);
    await reload();
    setText('');
    const n = r.plan.workouts.length;
    setMsg(`Imported "${r.plan.name}" with ${n} workout${n === 1 ? '' : 's'}.`);
  };

  const onFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const content = await file.text();
    input.value = '';
    setText(content);
    await doImport(content);
  };

  if (editing) {
    return (
      <PlanEditor
        initial={editing.plan}
        isNew={editing.isNew}
        history={knownExercises(null, data.sessions)}
        onCancel={() => setEditing(null)}
        onSave={async (p) => {
          await savePlan(editing.isNew ? { ...p, importedAt: new Date().toISOString() } : p);
          await reload();
          setEditing(null);
          setErrors([]);
          setMsg(editing.isNew ? `Created "${p.name}".` : `Saved "${p.name}".`);
        }}
      />
    );
  }

  return (
    <section>
      <h2 class="h">Plan</h2>

      {hasDraft && <p class="notice">Finish or discard the workout in progress before changing the plan.</p>}
      {msg && (
        <p class="ok" role="status">
          ✓ {msg}
        </p>
      )}
      {plan && (
        <article class="card">
          <h3>Current plan: {plan.name}</h3>
          <p class="muted">Imported {new Date(plan.importedAt).toLocaleDateString()}</p>
          <p>{scheduleSummary(plan)}</p>
          <div class="row">
            <button type="button" class="btn" disabled={hasDraft} onClick={() => setEditing({ plan, isNew: false })}>
              Edit plan
            </button>
          </div>
          <ExportPlan plan={plan} />
          {plan.workouts.map((w) => (
            <div key={w.id} class="plan-day">
              <h4>{w.name}</h4>
              {w.notes && <p class="muted">{w.notes}</p>}
              <table class="plan-table">
                <thead>
                  <tr>
                    <th>Exercise</th>
                    <th class="r">Sets × reps</th>
                    <th class="r">Start</th>
                    <th class="r">+ per step</th>
                  </tr>
                </thead>
                <tbody>
                  {w.exercises.map((ex) => (
                    <tr key={`${ex.id}-${ex.name}`}>
                      <td>
                        {ex.name}
                        {ex.notes && <span class="muted note-line">{ex.notes}</span>}
                      </td>
                      <td class="r nowrap">
                        {ex.sets} × {rangeLabel(ex)}
                      </td>
                      <td class="r nowrap">{weightLabel(ex.start, ex.kind, plan.unit)}</td>
                      <td class="r nowrap">{ex.increment === 0 ? '—' : `${fmt(ex.increment)} ${plan.unit}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </article>
      )}

      <article class="card">
        <h3>{plan ? 'New plan' : 'Get started'}</h3>
        <p class="muted">Build a plan here, or import one as JSON (for example one written with an AI).</p>
        <button
          type="button"
          class="btn"
          disabled={hasDraft}
          onClick={() => setEditing({ plan: newPlan(data.settings.unit), isNew: true })}
        >
          Create a plan
        </button>
        <h4 class="sub">Import JSON</h4>
        <p class="muted">
          Choose a JSON file, or paste the JSON below. Importing replaces the current plan; your workout history is
          kept.
        </p>
        <label class={`btn file${hasDraft ? ' disabled' : ''}`}>
          Choose file…
          <input type="file" accept=".json,application/json,text/plain" disabled={hasDraft} onChange={onFile} />
        </label>
        <textarea
          aria-label="Plan JSON"
          placeholder='{ "name": "My plan", "workouts": [ … ] }'
          rows={6}
          value={text}
          onInput={(e) => setText(e.currentTarget.value)}
        />
        <div class="row">
          <button type="button" class="btn" disabled={hasDraft || !text.trim()} onClick={() => doImport(text)}>
            Import pasted JSON
          </button>
          <button type="button" class="btn ghost" disabled={hasDraft} onClick={() => doImport(samplePlan)}>
            Load sample plan
          </button>
        </div>
        {errors.length > 0 && (
          <div class="errors" role="alert">
            <p>
              <strong>! The plan wasn't imported.</strong> Fix these and try again:
            </p>
            <ul>
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}
        <details>
          <summary>See the plan format</summary>
          <p class="muted">
            <code>reps</code> can be <code>[8, 10]</code> or <code>"8-10"</code>. <code>increment</code> is added when
            a set at the top weight reaches the top of the range; use <code>0</code> for bodyweight moves.{' '}
            <code>start</code> is the first-session weight. <code>unit</code> is optional (kg by default).
          </p>
          <p class="muted">
            Optional: <code>kind</code> is <code>"weight"</code>, <code>"bodyweight"</code> or <code>"time"</code> (reps
            are then seconds, and the weight never increases automatically), and <code>notes</code> on a workout or
            exercise is shown while you train. <code>schedule</code> is <code>{'{"weekdays": {"wed": "Day A"}}'}</code> or{' '}
            <code>{'{"rotation": ["Day A", "Day B"]}'}</code>, naming workouts.
          </p>
          <pre>{JSON.stringify(samplePlan, null, 2)}</pre>
        </details>
      </article>

    </section>
  );
}

/** Export the current plan in the import format: as a file, or copied to the clipboard. */
function ExportPlan({ plan }: { plan: Plan }) {
  const [msg, setMsg] = useState('');
  const fileName = planFileName(plan.name);

  const download = () => {
    downloadText(planToJson(plan), fileName);
    setMsg(`Saved ${fileName} to your downloads.`);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(planToJson(plan));
      setMsg('Plan copied. Paste it anywhere to share or edit it.');
    } catch {
      setMsg("Couldn't copy here. Use Export file instead.");
    }
  };

  return (
    <div class="export">
      <div class="row">
        <button type="button" class="btn" onClick={download}>
          Export plan
        </button>
        <button type="button" class="btn ghost" onClick={copy}>
          Copy JSON
        </button>
      </div>
      {msg && (
        <p class="muted" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}
