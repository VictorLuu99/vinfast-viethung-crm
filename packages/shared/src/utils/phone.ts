/**
 * Normalize Vietnamese phone numbers to +84XXXXXXXXX format.
 * Accepts: 0xxxxxxxxx, 84xxxxxxxxx, +84xxxxxxxxx (with optional spaces, dashes, parens).
 * Throws on empty, too-short, too-long, or non-numeric input.
 */
export function normalizePhone(input: string): string {
  if (!input || input.trim() === '') {
    throw new Error('Phone required');
  }

  // Strip all separators: spaces, dashes, parentheses, dots
  const cleaned = input.replace(/[\s\-().]/g, '');

  // Validate: must be all digits, optionally with leading +
  if (!/^\+?\d+$/.test(cleaned)) {
    throw new Error('Phone contains invalid characters');
  }

  let digits = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned;

  // Handle leading 0 → replace with 84
  if (digits.startsWith('0')) {
    digits = '84' + digits.slice(1);
  }

  // Now digits should start with 84
  if (!digits.startsWith('84')) {
    throw new Error('Phone must be a Vietnamese number (leading 0, 84, or +84)');
  }

  if (digits.length < 11) {
    throw new Error('Phone too short');
  }
  if (digits.length > 12) {
    throw new Error('Phone too long');
  }

  return '+' + digits;
}
