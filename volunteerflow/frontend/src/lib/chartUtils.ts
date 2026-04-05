import { useState, useEffect } from 'react';

// ── Single shared MutationObserver ────────────────────────────────────────────
// All chart hooks subscribe to one observer instead of each creating their own.
// This means exactly one observer runs regardless of how many charts are mounted.

type Callback = () => void;
const _subscribers = new Set<Callback>();
let _observer: MutationObserver | null = null;

function ensureObserver() {
  if (typeof window === 'undefined' || _observer) return;
  _observer = new MutationObserver(() => {
    _subscribers.forEach((fn) => fn());
  });
  _observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
}

function subscribe(fn: Callback): () => void {
  ensureObserver();
  _subscribers.add(fn);
  return () => _subscribers.delete(fn);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function readPrimaryColor(): string {
  if (typeof window === 'undefined') return '#2563eb';
  const channels = getComputedStyle(document.documentElement)
    .getPropertyValue('--primary-600')
    .trim();
  return channels ? `rgb(${channels})` : '#2563eb';
}

function readIsDark(): boolean {
  if (typeof window === 'undefined') return false;
  return document.documentElement.classList.contains('dark');
}

// ── Hooks ─────────────────────────────────────────────────────────────────────

/** Returns the current --primary-600 CSS variable as an rgb() string.
 *  Reactively updates when the `class` attribute on <html> changes (theme toggle). */
export function usePrimaryColor(): string {
  const [color, setColor] = useState(readPrimaryColor);
  useEffect(() => {
    setColor(readPrimaryColor());
    return subscribe(() => setColor(readPrimaryColor()));
  }, []);
  return color;
}

/** Returns true when the <html> element has the `dark` class.
 *  Reactively updates on theme toggle. */
export function useIsDark(): boolean {
  const [dark, setDark] = useState(readIsDark);
  useEffect(() => {
    setDark(readIsDark());
    return subscribe(() => setDark(readIsDark()));
  }, []);
  return dark;
}
