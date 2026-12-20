import { useState } from 'preact/hooks';
import { downloadText } from '../lib/backup.ts';
import type { Data } from '../lib/db.ts';
import { Confirm } from '../components/Confirm.tsx';
import { deleteMealPlan, saveMealPlan, setActiveMealPlan } from '../lib/db.ts';
import { duplicateMealPlan, newMealPlan } from '../lib/mealPlanEdit.ts';
import {
  chosenOption, isEaten, itemLabel, mealLogFor, mealLogId, mealPlanToJson, optionLabel, optionMacroLine, parseMealPlan, plannedSlots, SLOTS,
} from '../lib/meals.ts';
import { planFileName } from '../lib/plan.ts';
import { sampleMealPlan } from '../lib/sampleMealPlan.ts';
import type { MealLog, MealPlan } from '../lib/types.ts';
import { dayKeyOf } from '../lib/weight.ts';
import { MealPlanEditor } from './MealPlanEditor.tsx';

interface Editing {
  plan: MealPlan;
  isNew: boolean;
}

const SAMPLE_JSON = `${JSON.stringify(sampleMealPlan, null, 2)}\n`;

interface Props {
  data: Data;
  reload: () => Promise<unknown>;
  onMealLog: (log: MealLog) => void;
}

/** Today's meals from the active meal plan, ticked off as they are eaten. */
export function Food({ data, reload, onMealLog }: Props) {
  const plan = data.mealPlan;
  const today = dayKeyOf(new Date());
  const [editing, setEditing] = useState<Editing | null>(null);
  const [msg, setMsg] = useState('');

  if (editing) {
    return (
      <MealPlanEditor
        initial={editing.plan}
        isNew={editing.isNew}
        activateDefault={editing.isNew ? !plan : undefined}
        onCancel={() => setEditing(null)}
        onSave={async (p, activate) => {
          await saveMealPlan(p, editing.isNew ? activate || !plan : false);
          await reload();
          setEditing(null);
          setMsg(editing.isNew ? `Created "${p.name}".` : `Saved "${p.name}".`);
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  if (!plan) {
    return (
      <section>
        <h2 class="h">Food</h2>
        <p class="lead-text">Follow your meal plan: the same five meals every day, ticked off as you eat them.</p>
        <MealPlanImport data={data} reload={reload} first />
        <article class="card">
          <h3>Or build one here</h3>
          <p class="muted">Add your meals, alternatives and foods in the app. Macros are optional.</p>
          <button type="button" class="btn" onClick={() => setEditing({ plan: newMealPlan(), isNew: true })}>
            Create a meal plan
          </button>
        </article>
      </section>
    );
  }

  const others = data.mealPlans.filter((m) => m.id !== plan.id).sort((a, b) => a.name.localeCompare(b.name));

  const slots = plannedSlots(plan);
  const eatenCount = slots.filter((s) => isEaten(data.mealLogs, today, s)).length;

  return (
    <section>
      <div class="session-head">
        <h2 class="h">Food</h2>
        <span class="muted">{plan.name}</span>
      </div>
      {msg && (
        <p class="ok" role="status">
          ✓ {msg}
        </p>
      )}
      <p class="food-progress">
        <strong>
          {eatenCount} of {slots.length}
        </strong>{' '}
        meals eaten today
      </p>

      {slots.map((slot) => {
        const meal = plan.meals[slot];
        if (!meal) return null;
        const eaten = isEaten(data.mealLogs, today, slot);
        const label = SLOTS.find((s) => s.key === slot)?.label ?? slot;
        const option = chosenOption(data.mealLogs, today, slot, meal);
        const chosen = meal.options[option] ?? meal.options[0];
        const items = chosen?.items ?? [];
        const macros = chosen ? optionMacroLine(chosen) : '';
        const log = (patch: { eaten?: boolean; option?: number }) =>
          onMealLog({
            id: mealLogId(today, slot),
            date: today,
            slot,
            eaten: patch.eaten ?? mealLogFor(data.mealLogs, today, slot)?.eaten ?? false,
            option: patch.option ?? option,
          });
        return (
          <article class={`card meal${eaten ? ' card-done' : ''}`} key={slot}>
            <div class="card-head">
              <h3>{label}</h3>
              <button
                type="button"
                class={`tick wide-tick${eaten ? ' on' : ''}`}
                aria-pressed={eaten}
                aria-label={`${label} eaten`}
                onClick={() => log({ eaten: !eaten })}
              >
                {eaten ? '✓ Eaten' : 'Mark eaten'}
              </button>
            </div>
            {meal.notes && <p class="note">{meal.notes}</p>}
            {meal.options.length > 1 && (
              <div class="options" role="group" aria-label={`${label} options`}>
                {meal.options.map((o, i) => (
                  <button
                    type="button"
                    key={i}
                    class={`option-chip${i === option ? ' on' : ''}`}
                    aria-pressed={i === option}
                    onClick={() => i !== option && log({ option: i })}
                  >
                    {optionLabel(o, i)}
                  </button>
                ))}
              </div>
            )}
            {items.length > 0 ? (
              <ul class="food-list">
                {items.map((it, i) => (
                  <li key={i}>{itemLabel(it)}</li>
                ))}
              </ul>
            ) : (
              <p class="muted">No foods listed.</p>
            )}
            {macros && <p class="muted macro-line">{macros}</p>}
            {chosen?.notes && (
              <details class="option-notes">
                <summary>Instructions</summary>
                <p>{chosen.notes}</p>
              </details>
            )}
          </article>
        );
      })}

      <h3 class="section-title">Meal plans</h3>
      <article class="card featured">
        <p class="eyebrow">In use</p>
        <h3>{plan.name}</h3>
        <p class="muted">{planSummary(plan)}</p>
        <div class="row">
          <button type="button" class="btn" onClick={() => setEditing({ plan, isNew: false })}>
            Edit
          </button>
          <button type="button" class="btn ghost" onClick={() => setEditing({ plan: duplicateMealPlan(plan), isNew: true })}>
            Duplicate
          </button>
        </div>
        <ExportMealPlan plan={plan} />
        <Confirm
          label="Delete meal plan"
          question={`Delete "${plan.name}"?${others.length ? ' Your newest other meal plan takes over.' : ''} Meals you've ticked off are kept.`}
          confirmLabel="Delete meal plan"
          onConfirm={async () => {
            await deleteMealPlan(plan.id);
            await reload();
            setMsg(`Deleted "${plan.name}".`);
          }}
        />
      </article>

      {others.map((m) => (
        <article class="card" key={m.id}>
          <h3>{m.name}</h3>
          <p class="muted">{planSummary(m)}</p>
          <div class="row">
            <button
              type="button"
              class="btn"
              onClick={async () => {
                await setActiveMealPlan(m.id);
                await reload();
                setMsg(`"${m.name}" is now your meal plan.`);
                window.scrollTo(0, 0);
              }}
            >
              Use this meal plan
            </button>
            <button type="button" class="btn ghost" onClick={() => setEditing({ plan: m, isNew: false })}>
              Edit
            </button>
            <button type="button" class="btn ghost" onClick={() => setEditing({ plan: duplicateMealPlan(m), isNew: true })}>
              Duplicate
            </button>
          </div>
          <ExportMealPlan plan={m} />
          <Confirm
            label="Delete meal plan"
            question={`Delete "${m.name}"? Meals you've ticked off are kept.`}
            confirmLabel="Delete meal plan"
            onConfirm={async () => {
              await deleteMealPlan(m.id);
              await reload();
              setMsg(`Deleted "${m.name}".`);
            }}
          />
        </article>
      ))}

      <article class="card">
        <h3>Add a meal plan</h3>
        <p class="muted">Keep several, e.g. one for training days or a cut, and switch between them. Your ticked-off meals stay.</p>
        <button type="button" class="btn" onClick={() => setEditing({ plan: newMealPlan(), isNew: true })}>
          Create a meal plan
        </button>
        <details>
          <summary>Import a meal plan</summary>
          <MealPlanImport data={data} reload={reload} first={false} />
        </details>
      </article>
    </section>
  );
}

/** "5 meals · 13 alternatives · 2800 kcal target" */
function planSummary(p: MealPlan): string {
  const slots = plannedSlots(p);
  const options = slots.reduce((n, s) => n + (p.meals[s]?.options.length ?? 0), 0);
  const parts = [`${slots.length} meal${slots.length === 1 ? '' : 's'}`];
  if (options > slots.length) parts.push(`${options} alternatives`);
  if (p.targets?.kcal) parts.push(`${p.targets.kcal} kcal target`);
  return parts.join(' · ');
}

function ExportMealPlan({ plan }: { plan: MealPlan }) {
  const [msg, setMsg] = useState('');
  const fileName = planFileName(plan.name);
  return (
    <div class="export">
      <div class="row">
        <button
          type="button"
          class="btn ghost"
          onClick={() => {
            downloadText(mealPlanToJson(plan), fileName);
            setMsg(`Saved ${fileName} to your downloads.`);
          }}
        >
          Export
        </button>
        <button
          type="button"
          class="btn ghost"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(mealPlanToJson(plan));
              setMsg('Meal plan copied.');
            } catch {
              setMsg("Couldn't copy here. Use Export instead.");
            }
          }}
        >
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

/** Import a meal plan from a file or pasted JSON, or start from the sample. */
function MealPlanImport({ data, reload, first }: { data: Data; reload: () => Promise<unknown>; first: boolean }) {
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [msg, setMsg] = useState('');

  const doImport = async (input: unknown) => {
    setMsg('');
    const r = parseMealPlan(input);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors([]);
    await saveMealPlan(r.plan, true);
    await reload();
    setText('');
    setMsg(`Imported "${r.plan.name}". It's now your meal plan.`);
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
    <div class={first ? 'card' : 'import-inline'}>
      {first && <h3>Get started</h3>}
      <p class="muted">
        Import a meal plan as JSON, for example one written with an AI{data.mealPlans.length > 0 ? '' : ', or try the sample'}. Macros (kcal,
        protein, carbs, fat) are optional.
      </p>
      <label class="btn file">
        Choose file…
        <input type="file" accept=".json,application/json,text/plain" onChange={onFile} />
      </label>
      <textarea
        aria-label="Meal plan JSON"
        placeholder='{ "name": "My meals", "meals": { "breakfast": { "items": [ … ] } } }'
        rows={5}
        value={text}
        onInput={(e) => setText(e.currentTarget.value)}
      />
      <div class="row">
        <button type="button" class="btn ghost" disabled={!text.trim()} onClick={() => doImport(text)}>
          Import pasted JSON
        </button>
        <button type="button" class="btn ghost" onClick={() => doImport(sampleMealPlan)}>
          Load sample meal plan
        </button>
        <button
          type="button"
          class="btn ghost"
          onClick={() => {
            downloadText(SAMPLE_JSON, 'sample-meal-plan.json');
            setMsg('Saved sample-meal-plan.json. Edit it, or give it to an AI as an example, then import it here.');
          }}
        >
          Download sample JSON
        </button>
      </div>
      {errors.length > 0 && (
        <div class="errors" role="alert">
          <p>
            <strong>! The meal plan wasn't imported.</strong> Fix these and try again:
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
        <summary>See the meal plan format</summary>
        <p class="muted">
          A meal has either <code>items</code> (one choice) or <code>options</code>: alternatives, each with an optional{' '}
          <code>name</code>, <code>notes</code> and its own <code>items</code>; you pick each day which one you had. If your plan gives
          macros per meal rather than per food, put <code>kcal</code>, <code>protein</code>, <code>carbs</code> and <code>fat</code> on the
          option. Daily <code>targets</code> on the plan are optional. Meals: <code>breakfast</code>, <code>snack</code>, <code>lunch</code>, <code>dinner</code>, <code>evening</code> (or{' '}
          <code>aamupala</code>, <code>välipala</code>, <code>lounas</code>, <code>illallinen</code>, <code>iltapala</code>). Leave out
          any you don't eat. Each food has <code>food</code> (its name) and optional <code>amount</code>, <code>unit</code>,{' '}
          <code>kcal</code>, <code>protein</code>, <code>carbs</code> and <code>fat</code> for that amount. A meal can have{' '}
          <code>notes</code>.
        </p>
        <pre>{SAMPLE_JSON}</pre>
      </details>
    </div>
  );
}
