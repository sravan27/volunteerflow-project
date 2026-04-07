const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email: string): string | null {
  if (!email?.trim()) return 'Email is required';
  if (!EMAIL_RE.test(email)) return 'Invalid email address';
  return null;
}

export function validateRequired(value: string, label: string): string | null {
  if (!value?.trim()) return `${label} is required`;
  return null;
}

export function validateName(value: string): string | null {
  if (!value?.trim()) return 'Name is required';
  if (value.trim().split(/\s+/).length < 2) return 'Please enter first and last name';
  return null;
}
