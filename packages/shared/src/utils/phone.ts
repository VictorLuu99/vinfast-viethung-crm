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

  // A bare 9-digit subscriber number lost its leading 0 (common when Excel strips it) —
  // prepend it. Takes priority over the 84-prefix reading: "846123456" is 0846123456
  // (084 network), not +84 with a 7-digit remainder.
  if (digits.length === 9 && !digits.startsWith('0') && !cleaned.startsWith('+')) {
    digits = '0' + digits;
  }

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

/**
 * Best-effort cleanup of a raw phone value into the local 0-leading display form.
 * Applies the same acceptance rules as normalizePhone (+84/84 → 0, bare 9-digit → add 0)
 * but never throws — returns the cleaned string even when it's still invalid, so the
 * user can see and fix what's left.
 */
export function cleanPhoneInput(input: string): string {
  let s = (input ?? '').replace(/[\s\-().]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (/^84\d{9}$/.test(s)) return '0' + s.slice(2);
  if (/^\d{9}$/.test(s) && !s.startsWith('0')) return '0' + s;
  return s;
}

/**
 * Validate a phone in any accepted form. Returns a Vietnamese error message, or null
 * when the value would pass normalizePhone.
 */
export function phoneError(input: string): string | null {
  const s = (input ?? '').replace(/[\s\-().]/g, '');
  if (!s) return 'Thiếu SĐT';
  if (!/^\+?\d+$/.test(s)) return 'SĐT chứa ký tự không hợp lệ';
  const d = s.startsWith('+') ? s.slice(1) : s;
  if (/^0\d{9}$/.test(d) || /^84\d{9}$/.test(d) || (/^\d{9}$/.test(d) && !d.startsWith('0')))
    return null;
  const total = d.startsWith('84') ? d.length - 2 + 1 : d.length; // digits counted in 0-leading form
  return `SĐT có ${total} số — cần đủ 10 số (03x/05x/07x/08x/09x)`;
}
