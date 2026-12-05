# Reeniäppi

A free, simple gym log. Import your training plan as JSON, log your sets, and the app suggests the next weight automatically.

Runs entirely in the browser. There's no server and no account, and all data stays on your device.

**Status:** milestones M1–M3 from the spec: plan import and export, workout logging, the progression engine with manual override, workout history (edit, delete) and per-exercise progress charts. Offline support, a home-screen install and backup (M4) are next.

## Run it

Requires Node.js 20.19+ (or 22.12+).

```bash
npm install
npm run dev        # opens http://localhost:5173
npm test           # unit tests: progression engine, plan parser, session and history helpers
npm run build      # type-check + production build into dist/
```

To try it on your phone on the same Wi-Fi, run `npm run dev -- --host` and open the "Network" address it prints.

## How weight increases work

- The app looks at the **last completed session** of an exercise and its **highest weight**.
- If **any** completed set at that weight reached the **top of the rep range**, the next session suggests that weight **+ the increment**. You can switch to **all sets** in Settings.
- Otherwise the weight stays the same. It never goes down automatically.
- Increases only apply to the **next session**, never in the middle of a workout.
- Tap the suggested weight to **override it for this session**. The override is cleared once the workout is saved.
- Sets you don't tick as done are ignored.
- `increment: 0` (bodyweight moves) never changes automatically; the app shows a hint when you reach the top of the range.

## Plan format

See `sample-plan.json`, or **Plan → See the plan format** in the app.

```json
{
  "name": "My plan",
  "unit": "kg",
  "workouts": [
    {
      "name": "Day A",
      "exercises": [
        { "name": "Bench press", "sets": 3, "reps": [8, 10], "increment": 2.5, "start": 40 }
      ]
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `name` | Plan name (required) |
| `unit` | `"kg"` or `"lb"`, optional, default kg |
| `workouts[].name` | Workout day name |
| `exercises[].name` | Exercise name; history follows exercises by name across plan re-imports |
| `sets` | Number of working sets (whole number ≥ 1) |
| `reps` | `[min, max]` or `"min-max"` |
| `increment` | Weight added when progression triggers (≥ 0) |
| `start` | First-session weight (≥ 0; added weight for bodyweight moves) |

## Project layout

```
src/
  lib/          pure logic + storage (tested)
    progression.ts   nextWeight(): the progression engine
    plan.ts          plan JSON validation
    session.ts       draft-session helpers
    history.ts       chart series, measures, axis ticks
    db.ts            IndexedDB via Dexie
  screens/      Train, History, Plan, Settings
  components/   NumInput, Confirm, Badge
  styles.css    palette and layout
```
