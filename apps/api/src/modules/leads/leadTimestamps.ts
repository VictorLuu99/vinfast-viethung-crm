/**
 * Derive consistent lead timestamps from an (optionally historical) status + receivedAt.
 *
 * Used by both the manual create flow and bulk import so that historical rows imported
 * from the monthly spreadsheet land with coherent timestamps instead of all being "now,
 * uncontacted". For a fresh lead (status 'uncontacted', no receivedAt) this reduces to the
 * original behavior: everything = now, acceptedAt/closedAt null.
 */
export function deriveLeadTimestamps(params: {
  status: string;
  receivedAt?: number | null;
  assigned: boolean;
  now: number;
}): {
  receivedAt: number;
  lastStatusAt: number;
  assignedAt: number | null;
  acceptedAt: number | null;
  closedAt: number | null;
} {
  const receivedAt = params.receivedAt ?? params.now;
  const status = params.status;
  const isTerminal = status === 'purchased' || status === 'lost';
  return {
    receivedAt,
    lastStatusAt: receivedAt,
    assignedAt: params.assigned ? receivedAt : null,
    // Anything past 'uncontacted' implies the sale already accepted the lead.
    acceptedAt: status !== 'uncontacted' ? receivedAt : null,
    closedAt: isTerminal ? receivedAt : null,
  };
}
