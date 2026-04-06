import { buildQuery } from '../utils/query';
import { formatHours, formatName } from '../utils/format';
import { validateEmail, validateRequired, validateName } from '../utils/validate';
import { isFutureDate, isPastDate } from '../utils/dates';

describe('buildQuery', () => {
  it('returns empty string for empty params', () => {
    expect(buildQuery({})).toBe('');
  });
  it('serializes string and number values', () => {
    expect(buildQuery({ search: 'jane', page: 1 })).toBe('?search=jane&page=1');
  });
  it('omits null, undefined, and empty string', () => {
    expect(buildQuery({ a: 'x', b: null, c: undefined, d: '' })).toBe('?a=x');
  });
  it('serializes boolean values', () => {
    expect(buildQuery({ active: true })).toBe('?active=true');
  });
});

describe('formatHours', () => {
  it('formats integer to one decimal', () => {
    expect(formatHours(4)).toBe('4.0 hrs');
  });
  it('formats decimal correctly', () => {
    expect(formatHours(2.5)).toBe('2.5 hrs');
  });
});

describe('formatName', () => {
  it('joins first and last name', () => {
    expect(formatName('Jane', 'Doe')).toBe('Jane Doe');
  });
  it('trims extra whitespace', () => {
    expect(formatName('Jane', '')).toBe('Jane');
  });
});

describe('validateEmail', () => {
  it('returns null for valid email', () => {
    expect(validateEmail('user@example.com')).toBeNull();
  });
  it('returns error for empty string', () => {
    expect(validateEmail('')).toBe('Email is required');
  });
  it('returns error for missing @', () => {
    expect(validateEmail('notanemail')).toBe('Invalid email address');
  });
  it('returns error for missing domain', () => {
    expect(validateEmail('user@')).toBe('Invalid email address');
  });
});

describe('validateRequired', () => {
  it('returns null for non-empty string', () => {
    expect(validateRequired('hello', 'Field')).toBeNull();
  });
  it('returns error for empty string', () => {
    expect(validateRequired('', 'Name')).toBe('Name is required');
  });
  it('returns error for whitespace-only', () => {
    expect(validateRequired('   ', 'Name')).toBe('Name is required');
  });
});

describe('validateName', () => {
  it('returns null for first and last name', () => {
    expect(validateName('Jane Doe')).toBeNull();
  });
  it('returns error for single word', () => {
    expect(validateName('Jane')).toBe('Please enter first and last name');
  });
  it('returns error for empty string', () => {
    expect(validateName('')).toBe('Name is required');
  });
});

describe('isFutureDate / isPastDate', () => {
  it('isFutureDate returns true for future date', () => {
    expect(isFutureDate('2099-01-01')).toBe(true);
  });
  it('isFutureDate returns false for past date', () => {
    expect(isFutureDate('2000-01-01')).toBe(false);
  });
  it('isPastDate returns true for past date', () => {
    expect(isPastDate('2000-01-01')).toBe(true);
  });
  it('isPastDate returns false for future date', () => {
    expect(isPastDate('2099-01-01')).toBe(false);
  });
  it('returns false for null input', () => {
    expect(isFutureDate(null)).toBe(false);
    expect(isPastDate(null)).toBe(false);
  });
});
