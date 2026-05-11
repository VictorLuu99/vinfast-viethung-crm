import { z } from 'zod';

export const KPI_SCOPES = ['sale', 'branch'] as const;
export const KPI_METRICS = ['orders_count', 'revenue'] as const;

export const kpiScopeSchema = z.enum(KPI_SCOPES);
export const kpiMetricSchema = z.enum(KPI_METRICS);

export const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Period must be YYYY-MM');

export const createKpiTargetInputSchema = z.object({
  period: periodSchema,
  scope: kpiScopeSchema,
  scopeId: z.string().min(1),
  metric: kpiMetricSchema,
  targetValue: z.number().int().nonnegative(),
});

export const updateKpiTargetInputSchema = z.object({
  targetValue: z.number().int().nonnegative(),
});

export type CreateKpiTargetInput = z.infer<typeof createKpiTargetInputSchema>;
export type UpdateKpiTargetInput = z.infer<typeof updateKpiTargetInputSchema>;

/**
 * Parse 'YYYY-MM' period string into UTC epoch ms range [start, end).
 * start = first ms of the month; end = first ms of next month.
 */
export function periodToRange(period: string): { start: number; end: number } {
  const [yearStr, monthStr] = period.split('-');
  const year = parseInt(yearStr!, 10);
  const month = parseInt(monthStr!, 10);
  const start = Date.UTC(year, month - 1, 1);
  const end = Date.UTC(year, month, 1);
  return { start, end };
}

/** Return current month as 'YYYY-MM' string in UTC. */
export function currentPeriod(): string {
  const d = new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}
