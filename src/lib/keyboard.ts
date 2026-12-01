// Is the on-screen keyboard up? iOS doesn't say, so we track focus on text fields (and the visual viewport as a backup).
const TEXT = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=range]):not([type=file]):not([readonly]), textarea:not([readonly]), select, [contenteditable=""], [contenteditable=true]';
let editing = false;
const subs = new Set<(v: boolean) => void>();
const set = (v: boolean) => {
  if (v === editing) return;
  editing = v;
  document.documentElement.toggleAttribute('data-kb', v && matchMedia('(pointer: coarse)').matches);
  subs.forEach(f => f(v));
};
if (typeof document !== 'undefined') {
  document.addEventListener('focusin', e => { if ((e.target as Element)?.matches?.(TEXT)) set(true); });
  document.addEventListener('focusout', () => setTimeout(() => set(!!document.activeElement?.matches?.(TEXT)), 60));
}
export const isEditing = () => editing;
export function onEditing(f: (v: boolean) => void) { subs.add(f); return () => { subs.delete(f); }; }
