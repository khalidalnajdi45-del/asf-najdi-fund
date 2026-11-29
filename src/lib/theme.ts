/** Light (default), dark, or follow the device. Stored per device. */
export type Theme = 'light' | 'dark' | 'system';
const KEY = 'asf-theme';
const mq = () => (typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null);

export function getTheme(): Theme {
  try { const t = localStorage.getItem(KEY); return t === 'dark' || t === 'system' ? t : 'light'; } catch { return 'light'; }
}
export function applyTheme(t: Theme = getTheme()) {
  const dark = t === 'dark' || (t === 'system' && !!mq()?.matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#140c18' : '#F6F1E8');
}
export function setTheme(t: Theme) {
  try { localStorage.setItem(KEY, t); } catch {}
  applyTheme(t);
}
let watching = false;
/** Keep «system» in sync when the device switches between light and dark. */
export function watchSystemTheme() {
  if (watching) return; watching = true;
  mq()?.addEventListener?.('change', () => { if (getTheme() === 'system') applyTheme('system'); });
  applyTheme();
}
