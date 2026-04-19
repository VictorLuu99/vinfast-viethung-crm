import { describe, it, expect } from 'vitest';
import {
  mainMenuKeyboard,
  priorityKeyboard,
  statusKeyboard,
  confirmKeyboard,
} from '../keyboards.js';

describe('mainMenuKeyboard', () => {
  it('sale sees leads + search + reports + leaderboard', () => {
    const kb = mainMenuKeyboard('sale');
    const texts = kb.inline_keyboard.flat().map(b => b.text);
    expect(texts).toContain('📋 Lead của tôi');
    expect(texts).toContain('🔍 Tra khách');
    expect(texts).toContain('📊 Báo cáo tôi');
    expect(texts).toContain('🏆 Xếp hạng');
  });
  it('marketing sees create-lead + search only', () => {
    const kb = mainMenuKeyboard('marketing');
    const texts = kb.inline_keyboard.flat().map(b => b.text);
    expect(texts).toContain('➕ Tạo lead mới');
    expect(texts).toContain('🔍 Tra khách');
    expect(texts.some(t => t.includes('Lead của tôi'))).toBe(false);
  });
  it('admin gets URL button only', () => {
    const kb = mainMenuKeyboard('admin', 'https://crm.example');
    expect(kb.inline_keyboard[0]![0]!.url).toBe('https://crm.example');
  });
});

describe('statusKeyboard', () => {
  it('hides current status button', () => {
    const kb = statusKeyboard('leadX', 'considering');
    const texts = kb.inline_keyboard.flat().map(b => b.text);
    // The current status "considering" (Đang cân nhắc) should NOT appear as a button
    expect(texts.some(t => t.includes('Đang cân nhắc'))).toBe(false);
  });
  it('includes purchase + lost for active leads', () => {
    const kb = statusKeyboard('leadX', 'considering');
    const texts = kb.inline_keyboard.flat().map(b => b.text);
    expect(texts.some(t => t.includes('Chốt xe'))).toBe(true);
    expect(texts.some(t => t.includes('Mất lead'))).toBe(true);
  });
  it('omits purchase/lost row when status is already terminal', () => {
    const kb = statusKeyboard('leadX', 'purchased');
    const texts = kb.inline_keyboard.flat().map(b => b.text);
    expect(texts.some(t => t.includes('Chốt xe'))).toBe(false);
    expect(texts.some(t => t.includes('Mất lead'))).toBe(false);
  });
});

describe('confirmKeyboard', () => {
  it('contains yes + no with provided callbacks', () => {
    const kb = confirmKeyboard('yes.cb', 'no.cb');
    expect(kb.inline_keyboard[0]![0]!.callback_data).toBe('yes.cb');
    expect(kb.inline_keyboard[0]![1]!.callback_data).toBe('no.cb');
  });
});
