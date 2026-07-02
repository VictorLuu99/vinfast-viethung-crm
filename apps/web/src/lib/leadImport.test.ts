import { describe, it, expect } from 'vitest';
import {
  normalizeVi,
  parseStatus,
  parseReceivedAt,
  detectSwappedSerialDates,
  parseSource,
  parsePriority,
  matchVehicles,
  matchSale,
} from './leadImport';

/** Excel serial day for a UTC date (days since 1899-12-30). */
function excelSerial(y: number, m: number, d: number) {
  return Date.UTC(y, m - 1, d) / 86_400_000 + 25569;
}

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

  it('swaps day/month on serials when the sheet signature says Excel mis-parsed m/d', () => {
    // User typed 12/5/2026 (12 May); US-locale Excel stored Dec 5 as a date cell.
    const ms = parseReceivedAt(excelSerial(2026, 12, 5), true)!;
    const d = new Date(ms);
    expect([d.getUTCMonth(), d.getUTCDate()]).toEqual([4, 12]); // May 12
  });

  it('leaves serials with day > 12 alone even when swapping is on', () => {
    const ms = parseReceivedAt(excelSerial(2026, 5, 28), true)!;
    const d = new Date(ms);
    expect([d.getUTCMonth(), d.getUTCDate()]).toEqual([4, 28]); // May 28 unchanged
  });

  it('swaps a future serial date into the past even without the signature', () => {
    const now = Date.UTC(2026, 6, 2); // "today" = 2 Jul 2026
    const ms = parseReceivedAt(excelSerial(2026, 12, 5), false, now)!;
    const d = new Date(ms);
    expect([d.getUTCMonth(), d.getUTCDate()]).toEqual([4, 12]); // Dec 5 → May 12
  });

  it('keeps a past serial date as-is without the signature', () => {
    const now = Date.UTC(2026, 6, 2);
    const ms = parseReceivedAt(excelSerial(2026, 5, 6), false, now)!;
    const d = new Date(ms);
    expect([d.getUTCMonth(), d.getUTCDate()]).toEqual([4, 6]); // May 6 unchanged
  });

  it('reads month>12 slash text as US m/d (the only valid reading)', () => {
    const ms = parseReceivedAt('5/28/2026')!;
    const d = new Date(ms);
    expect([d.getMonth(), d.getDate()]).toEqual([4, 28]); // May 28
  });
});

describe('detectSwappedSerialDates', () => {
  it('detects serial dates mixed with unambiguous d/m text', () => {
    expect(detectSwappedSerialDates([excelSerial(2026, 12, 5), '15/5/2026', ''])).toBe(true);
  });
  it('stays off for all-serial or all-text columns', () => {
    expect(detectSwappedSerialDates([excelSerial(2026, 5, 6), excelSerial(2026, 6, 1)])).toBe(false);
    expect(detectSwappedSerialDates(['15/5/2026', '1/6/2026'])).toBe(false);
    expect(detectSwappedSerialDates([])).toBe(false);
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

describe('matchSale', () => {
  // Mirrors real system sale displayNames (incl. branch suffix and occasional honorific).
  const sales = [
    { id: 'u-hao', displayName: 'Chị Hảo - CS1', branchId: 'cs1' },
    { id: 'u-hongngoc', displayName: 'Hồng Ngọc - CS1', branchId: 'cs1' },
    { id: 'u-phuong', displayName: 'Phương - CS1', branchId: 'cs1' },
    { id: 'u-thanhtoan', displayName: 'Thanh Toan - CS2', branchId: 'cs2' },
    { id: 'u-thanhthanh', displayName: 'Thanh Thanh - CS2', branchId: 'cs2' },
    { id: 'u-hatrang', displayName: 'Hà Trang - CS2', branchId: 'cs2' },
    { id: 'u-huyen', displayName: 'Nguyễn Huyền - CS5', branchId: 'cs5' },
    { id: 'u-thuha', displayName: 'Thu Hà - CS4', branchId: 'cs4' },
    { id: 'u-yumi', displayName: 'My Yumi - CS4', branchId: 'cs4' },
    { id: 'u-quach', displayName: 'Quách Đạt - CS6', branchId: 'cs6' },
    { id: 'u-thien', displayName: 'Nguyễn Thiện - CS6', branchId: 'cs6' },
  ];

  it('matches via token-subset when a middle name differs', () => {
    // sheet "Quách Thế Đạt" → system "Quách Đạt"
    expect(matchSale('Quách Thế Đạt - CS6', sales)).toBe('u-quach');
  });

  it('matches with honorific + branch suffix stripped', () => {
    expect(matchSale('Chị Hồng Ngọc - CS1', sales)).toBe('u-hongngoc');
    expect(matchSale('Nguyễn Huyền - CS5', sales)).toBe('u-huyen');
    expect(matchSale('Chị Hảo - CS1', sales)).toBe('u-hao');
  });

  it('matches by partial name within the branch', () => {
    expect(matchSale('Chị Trang - CS2', sales)).toBe('u-hatrang');
    expect(matchSale('Yumi - CS4', sales)).toBe('u-yumi');
    expect(matchSale('Chị Hà - CS4', sales)).toBe('u-thuha');
  });

  it('returns undefined when ambiguous (do not guess)', () => {
    // "Thanh" matches both "Thanh Toan" and "Thanh Thanh" in CS2.
    expect(matchSale('Chị Thanh - CS2', sales)).toBeUndefined();
  });

  it('returns undefined when no candidate matches', () => {
    expect(matchSale('Dương Suri - CS3', sales)).toBeUndefined();
    expect(matchSale('', sales)).toBeUndefined();
    expect(matchSale(null, sales)).toBeUndefined();
  });
});
