import { describe, it, expect } from 'vitest';
import { createUserInputSchema } from './user.js';

const base = {
  username: 'testuser',
  password: 'Password123',
  fullName: 'Test',
  displayName: 'Test',
  phone: null,
};

describe('createUserInputSchema telegramChatId', () => {
  it('accepts sale without chatId (telegram is optional)', () => {
    const r = createUserInputSchema.safeParse({ ...base, role: 'sale', branchId: 'br1' });
    expect(r.success).toBe(true);
  });

  it('accepts sale with chatId', () => {
    const r = createUserInputSchema.safeParse({
      ...base,
      role: 'sale',
      branchId: 'br1',
      telegramChatId: '123456789',
    });
    expect(r.success).toBe(true);
  });

  it('accepts marketing without chatId (telegram is optional)', () => {
    const r = createUserInputSchema.safeParse({ ...base, role: 'marketing', branchId: null });
    expect(r.success).toBe(true);
  });

  it('accepts marketing with chatId', () => {
    const r = createUserInputSchema.safeParse({
      ...base,
      role: 'marketing',
      branchId: null,
      telegramChatId: '123456789',
    });
    expect(r.success).toBe(true);
  });

  it('accepts admin WITHOUT chatId', () => {
    const r = createUserInputSchema.safeParse({ ...base, role: 'admin', branchId: 'br1' });
    expect(r.success).toBe(true);
  });

  it('accepts super_admin WITHOUT chatId', () => {
    const r = createUserInputSchema.safeParse({ ...base, role: 'super_admin', branchId: null });
    expect(r.success).toBe(true);
  });

  it('rejects invalid chatId format (letters) when provided', () => {
    const r = createUserInputSchema.safeParse({
      ...base,
      role: 'sale',
      branchId: 'br1',
      telegramChatId: 'abc123',
    });
    expect(r.success).toBe(false);
  });

  it('rejects too-short chatId (< 6 digits) when provided', () => {
    const r = createUserInputSchema.safeParse({
      ...base,
      role: 'sale',
      branchId: 'br1',
      telegramChatId: '12345',
    });
    expect(r.success).toBe(false);
  });
});
