import { useState } from 'preact/hooks';

interface Props {
  label: string;
  question: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
}

/** Button that asks for confirmation inline (browser confirm() dialogs are avoided). */
export function Confirm({ label, question, confirmLabel, onConfirm }: Props) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" class="btn ghost" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <div class="confirm" role="alertdialog" aria-label={question}>
      <p>{question}</p>
      <div class="row">
        <button
          type="button"
          class="btn"
          onClick={() => {
            setOpen(false);
            void onConfirm();
          }}
        >
          {confirmLabel}
        </button>
        <button type="button" class="btn ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
