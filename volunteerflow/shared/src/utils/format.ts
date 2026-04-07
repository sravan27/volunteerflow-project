import { format } from 'date-fns';

export function formatDate(
  dateStr: string | null | undefined,
  fmt = 'MMM d, yyyy',
): string {
  if (!dateStr) return '—';
  try {
    return format(new Date(dateStr), fmt);
  } catch {
    return dateStr;
  }
}

export function formatHours(hours: number): string {
  return `${hours.toFixed(1)} hrs`;
}

export function formatName(firstName: string, lastName: string): string {
  return `${firstName} ${lastName}`.trim();
}
