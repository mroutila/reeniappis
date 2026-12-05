interface Props {
  message: string;
  onBackup: () => void;
  onLater: () => void;
}

/** Gentle nudge to save a backup file. Shown only when there is something new to lose. */
export function BackupReminder({ message, onBackup, onLater }: Props) {
  return (
    <div class="reminder" role="status">
      <p>
        <strong>Back up your workouts</strong>
        <br />
        <span class="muted">{message}</span>
      </p>
      <div class="row">
        <button type="button" class="btn" onClick={onBackup}>
          Back up now
        </button>
        <button type="button" class="btn ghost" onClick={onLater}>
          Later
        </button>
      </div>
    </div>
  );
}
