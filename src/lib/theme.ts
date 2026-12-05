import type { Theme } from './types.ts';

const KEY = 'reeniappi-theme';
const QUERY = '(prefers-color-scheme: dark)';

export function systemPrefersDark(): boolean {
  return typeof matchMedia === 'function' && matchMedia(QUERY).matches;
}

/** The theme actually showing: "system" resolves to the device setting. */
export function effectiveTheme(theme: Theme): 'light' | 'dark' {
  return theme === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : theme;
}

/**
 * Apply a theme to the page. Light/dark set data-theme on <html>; "system" removes it so the
 * CSS media query decides. Also mirrored to localStorage so index.html can apply it before
 * the first paint (IndexedDB loads too late to avoid a flash).
 */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
  const dark = effectiveTheme(theme) === 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#424874' : '#dcd6f7');
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Storage can be unavailable (private mode); the theme still applies for this visit.
  }
}

/** Call back when the device switches between light and dark. Returns an unsubscribe function. */
export function onSystemThemeChange(cb: () => void): () => void {
  if (typeof matchMedia !== 'function') return () => {};
  const mq = matchMedia(QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
