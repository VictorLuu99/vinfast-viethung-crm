import { describe, it, expect } from 'vitest';
import { deriveLeadTimestamps } from '../../modules/leads/leadTimestamps.js';

describe('deriveLeadTimestamps', () => {
  const now = 1_700_000_000_000;

  it('fresh uncontacted lead = everything now, no accepted/closed', () => {
    const t = deriveLeadTimestamps({ status: 'uncontacted', receivedAt: null, assigned: true, now });
    expect(t.receivedAt).toBe(now);
    expect(t.lastStatusAt).toBe(now);
    expect(t.assignedAt).toBe(now);
    expect(t.acceptedAt).toBeNull();
    expect(t.closedAt).toBeNull();
  });

  it('unassigned lead has null assignedAt', () => {
    const t = deriveLeadTimestamps({ status: 'uncontacted', receivedAt: null, assigned: false, now });
    expect(t.assignedAt).toBeNull();
  });

  it('historical non-uncontacted status sets acceptedAt = receivedAt', () => {
    const receivedAt = 1_650_000_000_000;
    const t = deriveLeadTimestamps({ status: 'visited', receivedAt, assigned: true, now });
    expect(t.receivedAt).toBe(receivedAt);
    expect(t.lastStatusAt).toBe(receivedAt);
    expect(t.acceptedAt).toBe(receivedAt);
    expect(t.closedAt).toBeNull();
  });

  it('terminal status sets closedAt = receivedAt', () => {
    const receivedAt = 1_650_000_000_000;
    expect(deriveLeadTimestamps({ status: 'purchased', receivedAt, assigned: true, now }).closedAt).toBe(receivedAt);
    expect(deriveLeadTimestamps({ status: 'lost', receivedAt, assigned: true, now }).closedAt).toBe(receivedAt);
  });
});
