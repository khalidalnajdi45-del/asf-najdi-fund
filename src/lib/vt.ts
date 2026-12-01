// Shared-element page transitions with the View Transitions API (Safari 18+, Chrome 111+).
// Tap an element marked data-vt="key" → it morphs into the element rendered with <VtHero k="key"> on the next page.
let pending: string | null = null;

export function vtSupported() {
  return typeof document !== 'undefined' && 'startViewTransition' in document
    && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}
export function vtStart(el: Element | null, key: string) {
  if (!el || !vtSupported()) return;
  document.querySelectorAll<HTMLElement>('[data-vt-named]').forEach(x => { x.style.viewTransitionName = ''; x.removeAttribute('data-vt-named'); });
  (el as HTMLElement).style.viewTransitionName = 'vt-hero';
  el.setAttribute('data-vt-named', '');
  pending = key;
}
export const vtPending = () => pending;
export function vtDone() {
  pending = null;
  document.querySelectorAll<HTMLElement>('[data-vt-named]').forEach(x => { x.style.viewTransitionName = ''; x.removeAttribute('data-vt-named'); });
}
/** Wait (up to `ms`) for the destination hero to be on screen, so the morph has somewhere to land. */
export function vtWaitFor(key: string, ms = 650) {
  // timers, not requestAnimationFrame: rendering is paused while the browser holds the old snapshot
  return new Promise<void>(res => {
    const t0 = Date.now();
    const tick = () => {
      if (document.querySelector(`[data-vt-hero="${CSS.escape(key)}"]`) || Date.now() - t0 > ms) res();
      else setTimeout(tick, 30);
    };
    tick();
  });
}
/** Run a DOM update as a view transition when supported. */
export function vtRun(update: () => void, after?: () => void) {
  if (!vtSupported()) { update(); after?.(); return; }
  const key = pending;
  const t = (document as any).startViewTransition(async () => { update(); after?.(); if (key) await vtWaitFor(key); });
  // a slow page (or a hidden tab) can make the browser skip the animation — the page still updates
  t.ready?.catch(() => {}); t.updateCallbackDone?.catch(() => {});
  t.finished.catch(() => {}).finally(vtDone);
}
