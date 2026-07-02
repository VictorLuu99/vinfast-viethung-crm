import { describe, it, expect } from 'vitest';
import { normalizePhone, cleanPhoneInput, phoneError } from './phone.js';

describe('normalizePhone', () => {
  it('converts 0xxxxxxxxx to +84xxxxxxxxx', () => {
    expect(normalizePhone('0985880986')).toBe('+84985880986');
  });

  it('strips spaces, dashes, and parentheses', () => {
    expect(normalizePhone('098 588 0986')).toBe('+84985880986');
    expect(normalizePhone('098-588-0986')).toBe('+84985880986');
    expect(normalizePhone('(098) 588-0986')).toBe('+84985880986');
  });

  it('keeps already-normalized +84 numbers unchanged', () => {
    expect(normalizePhone('+84985880986')).toBe('+84985880986');
  });

  it('converts 84xxxxxxxxx (no plus) to +84xxxxxxxxx', () => {
    expect(normalizePhone('84985880986')).toBe('+84985880986');
  });

  it('accepts and keeps +84 prefix when user types both formats', () => {
    expect(normalizePhone('84 985 880 986')).toBe('+84985880986');
  });

  it('throws on empty or too-short input', () => {
    expect(() => normalizePhone('')).toThrow('Phone required');
    expect(() => normalizePhone('0985')).toThrow('Phone too short');
  });

  it('throws on non-numeric input', () => {
    expect(() => normalizePhone('hello')).toThrow();
  });

  it('throws if number has more than 12 digits after normalization', () => {
    expect(() => normalizePhone('098588098612345')).toThrow('Phone too long');
  });

  it('handles leading +84 with mixed separators', () => {
    expect(normalizePhone('+84 (985) 880-986')).toBe('+84985880986');
  });

  it('prepends the lost leading 0 to bare 9-digit numbers', () => {
    expect(normalizePhone('984184875')).toBe('+84984184875');
    expect(normalizePhone('369427152')).toBe('+84369427152');
  });

  it('reads a 9-digit number starting with 84 as an 084 subscriber, not an 84 prefix', () => {
    expect(normalizePhone('846123456')).toBe('+84846123456');
  });

  it('still rejects 9-digit numbers that already start with 0 (a digit is missing)', () => {
    expect(() => normalizePhone('037454702')).toThrow('Phone too short');
  });
});

describe('cleanPhoneInput', () => {
  it('converts +84/84 prefixes to the 0-leading display form', () => {
    expect(cleanPhoneInput('+84868600084')).toBe('0868600084');
    expect(cleanPhoneInput('84868600084')).toBe('0868600084');
  });
  it('prepends 0 to bare 9-digit numbers and strips separators', () => {
    expect(cleanPhoneInput('984 184 875')).toBe('0984184875');
    expect(cleanPhoneInput('097 404 6540')).toBe('0974046540');
  });
  it('returns still-invalid values unchanged apart from cleanup', () => {
    expect(cleanPhoneInput('037454702')).toBe('037454702');
    expect(cleanPhoneInput('9741')).toBe('9741');
  });
});

describe('phoneError', () => {
  it('accepts valid forms', () => {
    expect(phoneError('0984184875')).toBeNull();
    expect(phoneError('+84984184875')).toBeNull();
    expect(phoneError('984184875')).toBeNull();
  });
  it('flags short numbers with the digit count', () => {
    expect(phoneError('037454702')).toContain('9 số');
    expect(phoneError('97404654')).toContain('8 số');
  });
  it('flags empty and non-numeric values', () => {
    expect(phoneError('')).toBe('Thiếu SĐT');
    expect(phoneError('abc')).toContain('ký tự');
  });
});
