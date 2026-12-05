import { useEffect, useState } from 'preact/hooks';
import { canPromptInstall, isAndroid, isIOS, isStandalone, onInstallChange, promptInstall } from '../lib/pwa.ts';

function IosSteps() {
  return (
    <div class="platform">
      <h4>iPhone and iPad</h4>
      <ol class="steps">
        <li>
          <strong>Safari:</strong> tap the <strong>Share</strong> button (a square with an arrow) at the bottom of the screen,
          or at the top on iPad. <strong>Chrome or Firefox:</strong> tap <strong>Share</strong> in the address bar.
        </li>
        <li>
          Scroll the list and tap <strong>Add to Home Screen</strong>.
        </li>
        <li>
          Tap <strong>Add</strong>, then open Reeniäppi from the new icon on your home screen.
        </li>
      </ol>
    </div>
  );
}

function AndroidSteps() {
  return (
    <div class="platform">
      <h4>Android</h4>
      <ol class="steps">
        <li>
          <strong>Chrome:</strong> tap the <strong>⋮</strong> menu at the top right. <strong>Firefox:</strong> tap the{' '}
          <strong>⋮</strong> menu.
        </li>
        <li>
          Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>, then <strong>Install</strong>.
        </li>
        <li>Open Reeniäppi from the new icon on your home screen or in your app list.</li>
      </ol>
    </div>
  );
}

/**
 * How to put the app on the home screen, for iPhone and Android (this device's platform first),
 * with a one-tap Install button where the browser offers one. Hidden or shortened once installed.
 */
export function InstallCard({ variant }: { variant: 'welcome' | 'settings' }) {
  const [, rerender] = useState(0);
  const [msg, setMsg] = useState('');
  useEffect(() => onInstallChange(() => rerender((n) => n + 1)), []);

  if (isStandalone()) {
    if (variant === 'welcome') return null;
    return (
      <article class="card">
        <h3>App</h3>
        <p>✓ Installed on this device. It opens from your home screen and works offline.</p>
      </article>
    );
  }

  const androidFirst = isAndroid() && !isIOS();
  return (
    <article class={`card${variant === 'welcome' ? ' install-first' : ''}`}>
      <h3>Save the app to your home screen</h3>
      <p class="muted">
        It then opens full screen like a normal app and works without a connection.
        {variant === 'welcome' && ' Do this before logging workouts: on iPhone the home-screen app keeps its own data, separate from the browser.'}
      </p>
      {canPromptInstall() && (
        <button
          type="button"
          class="btn"
          onClick={async () => {
            const ok = await promptInstall();
            setMsg(ok ? 'Installing… open Reeniäppi from your home screen.' : '');
          }}
        >
          Install Reeniäppi
        </button>
      )}
      {msg && (
        <p class="muted" role="status">
          {msg}
        </p>
      )}
      {androidFirst ? (
        <>
          <AndroidSteps />
          <IosSteps />
        </>
      ) : (
        <>
          <IosSteps />
          <AndroidSteps />
        </>
      )}
      {variant === 'settings' && (
        <p class="muted">
          Already logged workouts in the browser? The installed app may keep its own storage, so export a backup here and
          import it in the app.
        </p>
      )}
    </article>
  );
}
