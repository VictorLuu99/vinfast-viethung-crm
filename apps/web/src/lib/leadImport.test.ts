import { describe, it, expect } from 'vitest';
import {
  normalizeVi,
  parseStatus,
  parseReceivedAt,
  parseSource,
  parsePriority,
  matchVehicles,
} from './leadImport';

describe('normalizeVi', () => {
  it('strips diacritics, lowercases, collapses whitespace', () => {
    expect(normalizeVi('  Đến  Cửa Hàng ')).toBe('den cua hang');
    expect(normalizeVi('Nhận Thông Tin')).toBe('nhan thong tin');
  });
});

describe('parseStatus', () => {
  it('maps canonical sheet labels to enum keys', () => {
    expect(parseStatus('Nhận thông tin')).toBe('new');
    expect(parseStatus('Đến cửa hàng')).toBe('visited');
    expect(parseStatus('Cân nhắc thêm')).toBe('considering');
    expect(parseStatus('Đã mua')).toBe('purchased');
    expect(parseStatus('Không mua')).toBe('lost');
    expect(parseStatus('Trả góp')).toBe('installment');
  });
  it('returns undefined for unknown / empty', () => {
    expect(parseStatus('')).toBeUndefined();
    expect(parseStatus(null)).toBeUndefined();
    expect(parseStatus('blah blah')).toBeUndefined();
  });
});

describe('parseReceivedAt', () => {
  it('parses d/m/yyyy (Vietnamese order)', () => {
    const ms = parseReceivedAt('1/6/2026')!;
    const d = new Date(ms);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(5); // June (0-indexed)
    expect(d.getDate()).toBe(1);
  });
  it('parses d-m-yy', () => {
    const ms = parseReceivedAt('15-6-26')!;
    expect(new Date(ms).getFullYear()).toBe(2026);
    expect(new Date(ms).getDate()).toBe(15);
  });
  it('parses Excel serial number', () => {
    // 46174 = 2026-06-01 as Excel serial day
    const ms = parseReceivedAt(46174)!;
    const d = new Date(ms);
    expect(d.getUTCFullYear()).toBe(2026);
    expect(d.getUTCMonth()).toBe(5);
  });
  it('parses strict ISO yyyy-mm-dd', () => {
    const ms = parseReceivedAt('2026-06-01')!;
    expect(new Date(ms).getFullYear()).toBe(2026);
  });
  it('returns undefined for empty / garbage / ambiguous slash dates', () => {
    expect(parseReceivedAt('')).toBeUndefined();
    expect(parseReceivedAt(null)).toBeUndefined();
    expect(parseReceivedAt('not a date')).toBeUndefined();
    expect(parseReceivedAt('99/99/2026')).toBeUndefined();
    // yyyy/m/d is NOT d/m and NOT strict ISO → rejected rather than mis-parsed as m/d
    expect(parseReceivedAt('2026/6/1')).toBeUndefined();
  });
});

describe('parseSource', () => {
  const sources = [
    { id: 'fb_ads', name: 'Facebook Ads' },
    { id: 'website', name: 'Website' },
  ];
  it('matches by id, name, and alias', () => {
    expect(parseSource('Website', sources)).toBe('website');
    expect(parseSource('Facebook Ads', sources)).toBe('fb_ads');
    expect(parseSource('FB Ads', sources)).toBe('fb_ads');
    expect(parseSource('CSKH cũ', sources)).toBe('old_customer');
    expect(parseSource('Comment FB', sources)).toBe('comment_fb');
  });
  it('returns undefined for unknown', () => {
    expect(parseSource('Khác', sources)).toBeUndefined();
    expect(parseSource('', sources)).toBeUndefined();
  });
});

describe('parsePriority', () => {
  it('maps Vietnamese and english forms', () => {
    expect(parsePriority('Nóng')).toBe('hot');
    expect(parsePriority('Ấm')).toBe('warm');
    expect(parsePriority('Lạnh')).toBe('cold');
    expect(parsePriority('hot')).toBe('hot');
  });
  it('returns undefined for unknown', () => {
    expect(parsePriority('xyz')).toBeUndefined();
    expect(parsePriority(null)).toBeUndefined();
  });
});

describe('matchVehicles', () => {
  const models = [
    { id: 'evo-grand', name: 'Evo Grand' },
    { id: 'evo-grand-lite', name: 'Evo Grand Lite' },
    { id: 'feliz', name: 'Feliz 2025' },
  ];
  it('matches a single model', () => {
    const r = matchVehicles('Evo Grand', models);
    expect(r.vehicleModelIds).toContain('evo-grand');
    expect(r.vehicleNote).toBeNull();
  });
  it('splits multiple tokens and matches each', () => {
    const r = matchVehicles('Evo Grand Lite và Feliz 2025', models);
    expect(r.vehicleModelIds).toEqual(expect.arrayContaining(['evo-grand-lite', 'feliz']));
  });
  it('puts unmatched tokens into vehicleNote', () => {
    const r = matchVehicles('Trả góp, Xe học sinh', models);
    expect(r.vehicleModelIds).toHaveLength(0);
    expect(r.vehicleNote).toBe('Trả góp, Xe học sinh');
  });
  it('mixes matched + unmatched', () => {
    const r = matchVehicles('Evo Grand / Trả góp', models);
    expect(r.vehicleModelIds).toContain('evo-grand');
    expect(r.vehicleNote).toBe('Trả góp');
  });
  it('handles empty', () => {
    expect(matchVehicles('', models)).toEqual({ vehicleModelIds: [], vehicleNote: null });
    expect(matchVehicles(null, models)).toEqual({ vehicleModelIds: [], vehicleNote: null });
  });
});
