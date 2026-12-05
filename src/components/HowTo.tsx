/** The short "how to use" guide, shown on first launch and in Settings. */
export function HowTo() {
  return (
    <ol class="howto">
      <li>
        <strong>Make a plan.</strong> Build it in the Plans tab, or import a JSON file, for example one an AI wrote for you.
        Give each exercise sets, a rep range and a starting weight. Add a schedule (weekdays or a rotation) if you like.
      </li>
      <li>
        <strong>Train.</strong> Open Train and start today's workout. Each set is filled in with the suggested weight: type your
        reps and tick the set done. Tap <strong>Finish workout</strong> at the end.
      </li>
      <li>
        <strong>Let the weight go up.</strong> When a set at your top weight reaches the top of the rep range, the next session
        suggests the weight plus the increase you set. Tap a suggested weight to change it for one session.
      </li>
      <li>
        <strong>Watch your progress.</strong> History shows a chart per exercise and every workout, which you can edit.
      </li>
      <li>
        <strong>Keep it safe.</strong> Your data stays on this device only. Install the app to your home screen (see Settings) and
        export a backup now and then; the app reminds you.
      </li>
    </ol>
  );
}
