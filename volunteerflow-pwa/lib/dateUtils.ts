import { formatDistanceToNow, parseISO, isValid } from 'date-fns';

/**
 * Safely format a date string as "X ago / in X".
 * Returns `fallback` if the input is missing or invalid.
 */
export function safeFormatDistance(
  dateStr: string | null | undefined,
  fallback = 'Unknown date',
): string {
  if (!dateStr) return fallback;
  const parsed = parseISO(dateStr);
  if (!isValid(parsed)) return fallback;
  return formatDistanceToNow(parsed, { addSuffix: true });
}
