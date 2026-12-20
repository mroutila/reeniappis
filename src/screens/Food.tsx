import { useState } from 'preact/hooks';
import { downloadText } from '../lib/backup.ts';
import type { Data } from '../lib/db.ts';
import { saveMealPlan } from '../lib/db.ts';
import {
  chosenOption, isEaten, itemLabel, mealLogFor, mealLogId, mealPlanToJson, optionLabel, optionMacroLine, parseMealPlan, plannedSlots, SLOTS,
} from '../lib/meals.ts';
import { planFileName } from '../lib/plan.ts';
import { sampleMealPlan } from '../lib/sampleMealPlan.ts';
import type { MealLog, MealPlan } from '../lib/types.ts';
import { dayKeyOf } from '../lib/weight.ts';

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

  if (!plan) {
    return (
      <section>
        <h2 class="h">Food</h2>
        <p class="lead-text">Follow your meal plan: the same five meals every day, ticked off as you eat them.</p>
        <MealPlanImport data={data} reload={reload} first />
      </section>
    );
  }

  const slots = plannedSlots(plan);
  const eatenCount = slots.filter((s) => isEaten(data.mealLogs, today, s)).length;

  return (
    <section>
      <div class="session-head">
        <h2 class="h">Food</h2>
        <span class="muted">{plan.name}</span>
      </div>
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

      <article class="card">
        <h3>Meal plan</h3>
        <ExportMealPlan plan={plan} />
        <details>
          <summary>Import a different meal plan</summary>
          <MealPlanImport data={data} reload={reload} first={false} />
        </details>
      </article>
    </section>
  );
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
