import { render } from 'preact';
import { App } from './app.tsx';
import { captureInstallPrompt } from './lib/pwa.ts';
import './styles.css';

captureInstallPrompt();

render(<App />, document.getElementById('app')!);
