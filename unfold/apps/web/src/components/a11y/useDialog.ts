// Every sheet and dialog behaves the same for a keyboard and a screen reader: focus moves into it when it opens, Tab
// and Shift+Tab stay inside it, Escape closes it, and focus goes back to whatever opened it when it closes.
import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), label:has(> input[hidden])';

/** Attach the returned ref to the dialog's box (the element with role="dialog" or inside it). */
export function useDialog<T extends HTMLElement>(onClose: () => void, open = true) {
  const ref = useRef<T>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    const box = ref.current;
    const items = () => (box ? Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement) : []);
    // the first thing to read is the dialog's heading; the first thing to press is its first control
    const first = box?.querySelector<HTMLElement>('[data-autofocus]') ?? items()[0] ?? box;
    if (box && !box.hasAttribute('tabindex')) box.setAttribute('tabindex', '-1');
    window.setTimeout(() => first?.focus({ preventScroll: true }), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); return; }
      if (e.key !== 'Tab' || !box) return;
      const list = items(); if (!list.length) { e.preventDefault(); return; }
      const a = list[0]!, z = list[list.length - 1]!;
      if (e.shiftKey && (document.activeElement === a || document.activeElement === box)) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      else if (!box.contains(document.activeElement)) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    // a phone's back button (or gesture) closes the sheet, as it does in an app, instead of leaving the page: the
    // sheet adds a step to the history while it is open (lib/nav.ts replaces that step when a sheet leads elsewhere)
    const id = Math.random().toString(36).slice(2);
    history.pushState({ ...(history.state ?? {}), lbDialog: id }, '');
    let popped = false;
    const onPop = (e: PopStateEvent) => {
      if (!e.isTrusted || (history.state as { lbDialog?: string } | null)?.lbDialog === id) return; // not a real back, or a sheet above this one went
      popped = true; close.current();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      // closed with its own button: take its step out of the history again
      if (!popped) window.setTimeout(() => { if ((history.state as { lbDialog?: string } | null)?.lbDialog === id) history.back(); }, 0);
      document.removeEventListener('keydown', onKey, true);
      if (back && document.contains(back)) window.setTimeout(() => back.focus({ preventScroll: true }), 0);
    };
  }, [open]);
  return ref;
}
