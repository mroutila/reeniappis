import { useEffect, useState } from 'preact/hooks';
import { CalendarExport } from '../components/CalendarExport.tsx';
import { Confirm } from '../components/Confirm.tsx';
import { downloadText } from '../lib/backup.ts';
import type { Data } from '../lib/db.ts';
import { deletePlan, savePlan, setActivePlan, setActivePlans } from '../lib/db.ts';
import { rangeLabel, weightLabel } from '../lib/kind.ts';
import { parsePlan, planFileName, planToJson } from '../lib/plan.ts';
import { knownExercises, knownIdMap, newPlan } from '../lib/planEdit.ts';
import { duplicatePlan, MAX_ACTIVE, sortPlans, withActivePlan, withoutActivePlan } from '../lib/plans.ts';
import { samplePlan } from '../lib/samplePlan.ts';
import { scheduleSummary } from '../lib/schedule.ts';
import type { Plan } from '../lib/types.ts';
import { fmt } from '../lib/util.ts';
import { PlanEditor } from './PlanEditor.tsx';

/** The sample plan in the import format, as a file would contain it. */
const SAMPLE_JSON = `${JSON.stringify(samplePlan, null, 2)}\n`;

interface Editing {
  plan: Plan;
  isNew: boolean;
  /** For new plans: whether "Make this my active plan" starts ticked. */
  activate: boolean;
}

interface Props {
  data: Data;
  reload: () => Promise<unknown>;
  /** Open the editor for a new plan right away (from the welcome screen). */
  startNew?: boolean;
  onStarted?: () => void;
}

export function PlanScreen({ data, reload, startNew = false, onStarted }: Props) {
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const hasDraftNow = data.sessions.some((s) => s.status === 'draft');
  const [editing, setEditing] = useState<Editing | null>(() =>
    startNew ? { plan: newPlan(data.settings.unit), isNew: true, activate: !hasDraftNow } : null,
  );
  useEffect(() => {
    if (startNew) onStarted?.();
  }, []);
  const hasDraft = data.sessions.some((s) => s.status === 'draft');
  const { plan } = data;
  const active = data.activePlans;
  const activeIds = active.map((p) => p.id);
  const others = sortPlans(data.plans, activeIds).filter((p) => !activeIds.includes(p.id));
  const [choosing, setChoosing] = useState<string | null>(null);

  const [sampleMsg, setSampleMsg] = useState('');
  const downloadSample = () => {
    downloadText(SAMPLE_JSON, 'sample-plan.json');
    setSampleMsg('Saved sample-plan.json. Edit it, or give it to an AI as an example, then import it here.');
  };
  const copySample = async () => {
    try {
      await navigator.clipboard.writeText(SAMPLE_JSON);
      setSampleMsg('Sample plan copied. Paste it into a note, or an AI chat as an example of the format.');
    } catch {
      setSampleMsg("Couldn't copy here. Use Download sample JSON instead.");
    }
  };

  const doImport = async (input: unknown) => {
    setMsg('');
    // Names you've logged before keep their ids, so a re-imported plan keeps its charts.
    const r = parsePlan(input, new Date(), knownIdMap(knownExercises(data.plans, data.sessions)));
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors([]);
    await savePlan(r.plan, true);
    await reload();
    setText('');
    const n = r.plan.workouts.length;
    setMsg(`Imported "${r.plan.name}" with ${n} workout${n === 1 ? '' : 's'}. It's now your active plan.`);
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

  const use = async (p: Plan) => {
    await setActivePlan(p);
    await reload();
    setMsg(`"${p.name}" is now your active plan.`);
  };

  const makeActive = async (p: Plan, replaceId?: string) => {
    const before = activeIds;
    await setActivePlans(withActivePlan(data.plans, before, p.id, replaceId));
    await reload();
    setChoosing(null);
    const replaced = active.find((a) => a.id === replaceId);
    setMsg(replaced ? `"${p.name}" is now active instead of "${replaced.name}".` : `"${p.name}" is now active${before.length ? ` alongside "${active[0].name}"` : ''}.`);
  };

  const stopUsing = async (p: Plan) => {
    await setActivePlans(withoutActivePlan(data.plans, activeIds, p.id));
    await reload();
    setMsg(`Stopped using "${p.name}". It stays in your plans.`);
  };

  const remove = async (p: Plan) => {
    await deletePlan(p.id);
    await reload();
    setMsg(`Deleted "${p.name}". Your workout history is kept.`);
  };

  if (editing) {
    return (
      <PlanEditor
        initial={editing.plan}
        isNew={editing.isNew}
        activateDefault={editing.isNew ? editing.activate : undefined}
        canActivate={!hasDraft}
        history={knownExercises(data.plans.filter((p) => p.id !== editing.plan.id), data.sessions)}
        onCancel={() => setEditing(null)}
        onSave={async (p, activate) => {
          const saved = editing.isNew ? { ...p, importedAt: new Date().toISOString() } : p;
          await savePlan(saved, editing.isNew ? activate : p.id === plan?.id);
          await reload();
          setEditing(null);
          setErrors([]);
          setMsg(
            editing.isNew
              ? `Created "${p.name}"${activate ? ". It's now your active plan." : '. Tap "Use this plan" when you want to switch.'}`
              : `Saved "${p.name}".`,
          );
        }}
      />
    );
  }

  return (
    <section>
      <h2 class="h">Plans</h2>

      {hasDraft && (
        <p class="notice">A workout is in progress: finish or discard it before changing or switching the active plan.</p>
      )}
      {msg && (
        <p class="ok" role="status">
          ✓ {msg}
        </p>
      )}

      {active.length > 1 && <h3 class="section-title">Active plans</h3>}
      {active.map((p) => {
        const other = active.find((x) => x.id !== p.id);
        return (
          <article class="card featured" key={p.id}>
            <p class="eyebrow">Active plan</p>
            <h2 class="h">{p.name}</h2>
            <p>{scheduleSummary(p)}</p>
            <div class="row">
              <button type="button" class="btn" disabled={hasDraft} onClick={() => setEditing({ plan: p, isNew: false, activate: true })}>
                Edit
              </button>
              <button type="button" class="btn ghost" onClick={() => setEditing({ plan: duplicatePlan(p), isNew: true, activate: false })}>
                Duplicate
              </button>
              {other && (
                <button type="button" class="btn ghost" disabled={hasDraft} onClick={() => stopUsing(p)}>
                  Stop using
                </button>
              )}
            </div>
            <ExportPlan plan={p} />
            {active.length === 1 && <CalendarExport plans={[p]} sessions={data.sessions} isActive />}
            <PlanDetails plan={p} />
            {!hasDraft && (
              <Confirm
                label="Delete plan"
                question={`Delete "${p.name}"?${
                  other ? ` "${other.name}" stays active.` : others.length ? ` "${others[0].name}" becomes your active plan.` : ''
                } Your workout history is kept.`}
                confirmLabel="Delete plan"
                onConfirm={() => remove(p)}
              />
            )}
          </article>
        );
      })}
      {active.length > 1 && (
        <article class="card">
          <CalendarExport plans={active} sessions={data.sessions} isActive title="Add all active plans to calendar" />
        </article>
      )}

      {others.length > 0 && <h3 class="section-title">Other plans</h3>}
      {others.map((p) => (
        <article class="card" key={p.id}>
          <div class="card-head">
            <h3>{p.name}</h3>
            <span class="muted nowrap">
              {p.workouts.length} workout{p.workouts.length === 1 ? '' : 's'}
            </span>
          </div>
          <p class="muted">{scheduleSummary(p)}</p>
          {choosing === p.id ? (
            <div class="confirm" role="group" aria-label={`Make ${p.name} active`}>
              <p>Two plans can be active. Which one should "{p.name}" replace?</p>
              <div class="row">
                {active.map((a) => (
                  <button type="button" class="btn" key={a.id} onClick={() => makeActive(p, a.id)}>
                    Instead of {a.name}
                  </button>
                ))}
                <button type="button" class="btn ghost" onClick={() => setChoosing(null)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div class="row">
              {active.length < MAX_ACTIVE ? (
                <>
                  <button type="button" class="btn" disabled={hasDraft} onClick={() => makeActive(p)}>
                    {active.length ? 'Use alongside' : 'Use this plan'}
                  </button>
                  {active.length > 0 && (
                    <button type="button" class="btn ghost" disabled={hasDraft} onClick={() => use(p)}>
                      Switch to this plan
                    </button>
                  )}
                </>
              ) : (
                <button type="button" class="btn" disabled={hasDraft} onClick={() => setChoosing(p.id)}>
                  Make active
                </button>
              )}
              <button type="button" class="btn ghost" onClick={() => setEditing({ plan: p, isNew: false, activate: false })}>
                Edit
              </button>
              <button type="button" class="btn ghost" onClick={() => setEditing({ plan: duplicatePlan(p), isNew: true, activate: false })}>
                Duplicate
              </button>
            </div>
          )}
          <details>
            <summary>Show exercises</summary>
            <PlanDetails plan={p} />
          </details>
          <ExportPlan plan={p} />
          <CalendarExport plans={[p]} sessions={data.sessions} isActive={false} />
          <Confirm
            label="Delete plan"
            question={`Delete "${p.name}"? Your workout history is kept.`}
            confirmLabel="Delete plan"
            onConfirm={() => remove(p)}
          />
        </article>
      ))}

      <article class="card">
        <h3>{plan ? 'Add a plan' : 'Get started'}</h3>
        <p class="muted">
          Build a plan here, or import one as JSON (for example one written with an AI). You can keep several plans, e.g.
          one per training block, and switch between them; your history and charts are shared.
        </p>
        <button
          type="button"
          class="btn"
          onClick={() => setEditing({ plan: newPlan(data.settings.unit), isNew: true, activate: !hasDraft })}
        >
          Create a plan
        </button>
        <h4 class="sub">Import JSON</h4>
        <p class="muted">
          Choose a JSON file, or paste the JSON below. The plan is added to your plans and becomes the active one.
        </p>
        <label class={`btn ghost file${hasDraft ? ' disabled' : ''}`}>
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
          <button type="button" class="btn ghost" onClick={downloadSample}>
            Download sample JSON
          </button>
        </div>
        {sampleMsg && (
          <p class="muted" role="status">
            {sampleMsg}
          </p>
        )}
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
          <div class="row">
            <button type="button" class="btn ghost" onClick={copySample}>
              Copy sample JSON
            </button>
          </div>
          <pre>{SAMPLE_JSON}</pre>
        </details>
      </article>
    </section>
  );
}

/** Each workout's exercises as a compact table. */
function PlanDetails({ plan }: { plan: Plan }) {
  return (
    <>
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
              {w.exercises.map((ex, i) => (
                <tr key={`${i}-${ex.id}`}>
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
    </>
  );
}

/** Export a plan in the import format: as a file, or copied to the clipboard. */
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
        <button type="button" class="btn ghost" onClick={download}>
          Export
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
