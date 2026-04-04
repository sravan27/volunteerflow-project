import { useState, useEffect } from 'react';

function readPrimaryColor(): string {
  if (typeof window === 'undefined') return '#2563eb';
  const channels = getComputedStyle(document.documentElement)
    .getPropertyValue('--primary-600')
    .trim();
  return channels ? `rgb(${channels})` : '#2563eb';
}

/** Returns the current --primary-600 CSS variable as an rgb() string.
 *  Reactively updates when the `class` attribute on <html> changes (theme toggle). */
export function usePrimaryColor(): string {
  const [color, setColor] = useState(readPrimaryColor);

  useEffect(() => {
    const refresh = () => setColor(readPrimaryColor());
    refresh();
    const observer = new MutationObserver(refresh);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return color;
}

/** Returns true when the <html> element has the `dark` class.
 *  Reactively updates on theme toggle. */
export function useIsDark(): boolean {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const check = () => setDark(document.documentElement.classList.contains('dark'));
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return dark;
}
