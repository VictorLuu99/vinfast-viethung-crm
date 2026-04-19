import { describe, it, expect } from 'vitest';
import { encodeCallback, parseCallback } from '../router.js';

describe('callback encoding', () => {
  it('round-trips simple callback', () => {
    const data = encodeCallback('l.acc', ['01HXYZABCD1234567890ABCDEF']);
    const parsed = parseCallback(data);
    expect(parsed).toEqual({
      action: 'l.acc',
      args: ['01HXYZABCD1234567890ABCDEF'],
    });
  });

  it('round-trips multi-arg callback', () => {
    const data = encodeCallback('l.st', [
      '01HXYZABCD1234567890ABCDEF',
      'contacted',
    ]);
    const parsed = parseCallback(data);
    expect(parsed).toEqual({
      action: 'l.st',
      args: ['01HXYZABCD1234567890ABCDEF', 'contacted'],
    });
  });

  it('returns null for malformed input', () => {
    expect(parseCallback('')).toBeNull();
  });

  it('worst-case length stays under 64 bytes for all known patterns', () => {
    const ULID = '01HXYZABCD1234567890ABCDEF'; // 26 chars
    const samples = [
      encodeCallback('l.acc', [ULID]),
      encodeCallback('l.st', [ULID, 'negotiation']),
      encodeCallback('l.pr', [ULID, 'hot']),
      encodeCallback('l.note', [ULID]),
      encodeCallback('l.close', [ULID]),
      encodeCallback('l.lost', [ULID]),
      encodeCallback('l.det', [ULID]),
      encodeCallback('l.edit', [ULID]),
      encodeCallback('ml.tab', ['active', '99']),
      encodeCallback('nl.src', [ULID]),
      encodeCallback('nl.veh', [ULID]),
      encodeCallback('nl.sale', [ULID]),
      encodeCallback('nl.prio', ['warm']),
      encodeCallback('cp.veh', [ULID]),
      encodeCallback('cp.color', ['Trắng']),
      encodeCallback('cp.pay', ['installment']),
    ];
    for (const s of samples) {
      expect(new TextEncoder().encode(s).length).toBeLessThan(64);
    }
  });
});
