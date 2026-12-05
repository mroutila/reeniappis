import { useState } from 'preact/hooks';
import type { Data } from '../lib/db.ts';
import { savePlan } from '../lib/db.ts';
import { parsePlan, planFileName, planToJson } from '../lib/plan.ts';
import { samplePlan } from '../lib/samplePlan.ts';
import type { Plan } from '../lib/types.ts';
import { fmt } from '../lib/util.ts';

export function PlanScreen({ data, reload }: { data: Data; reload: () => Promise<unknown> }) {
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const hasDraft = data.sessions.some((s) => s.status === 'draft');
  const { plan } = data;

  const doImport = async (input: unknown) => {
    setMsg('');
    const r = parsePlan(input);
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

  return (
    <section>
      <h2 class="h">Plan</h2>

      {hasDraft && (
        <p class="notice">Finish or discard the workout in progress before importing a new plan.</p>
      )}

      <article class="card">
        <h3>Import a plan</h3>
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
        {msg && (
          <p class="ok" role="status">
            ✓ {msg}
          </p>
        )}
        <details>
          <summary>See the plan format</summary>
          <p class="muted">
            <code>reps</code> can be <code>[8, 10]</code> or <code>"8-10"</code>. <code>increment</code> is added when
            a set at the top weight reaches the top of the range; use <code>0</code> for bodyweight moves.{' '}
            <code>start</code> is the first-session weight. <code>unit</code> is optional (kg by default).
          </p>
          <pre>{JSON.stringify(samplePlan, null, 2)}</pre>
        </details>
      </article>

      {plan && (
        <article class="card">
          <h3>Current plan: {plan.name}</h3>
          <p class="muted">Imported {new Date(plan.importedAt).toLocaleDateString()}</p>
          <ExportPlan plan={plan} />
          {plan.workouts.map((w) => (
            <div key={w.name} class="plan-day">
              <h4>{w.name}</h4>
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
                    <tr key={ex.name}>
                      <td>{ex.name}</td>
                      <td class="r nowrap">
                        {ex.sets} × {ex.repMin}–{ex.repMax}
                      </td>
                      <td class="r nowrap">
                        {fmt(ex.start)} {plan.unit}
                      </td>
                      <td class="r nowrap">{ex.increment === 0 ? '—' : `${fmt(ex.increment)} ${plan.unit}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </article>
      )}
    </section>
  );
}

/** Export the current plan in the import format: as a file, or copied to the clipboard. */
function ExportPlan({ plan }: { plan: Plan }) {
  const [msg, setMsg] = useState('');
  const fileName = planFileName(plan.name);

  const download = () => {
    const url = URL.createObjectURL(new Blob([planToJson(plan)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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
