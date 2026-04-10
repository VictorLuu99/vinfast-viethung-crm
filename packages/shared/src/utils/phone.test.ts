import { describe, it, expect } from 'vitest';
import { normalizePhone } from './phone.js';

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
});
