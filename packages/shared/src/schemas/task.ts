import { z } from 'zod';

export const TASK_TYPES = ['call', 'test_drive', 'delivery', 'follow_up', 'other'] as const;
export type TaskType = (typeof TASK_TYPES)[number];
export const taskTypeSchema = z.enum(TASK_TYPES);

export const TASK_STATUSES = ['pending', 'done', 'overdue', 'cancelled'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const taskStatusSchema = z.enum(TASK_STATUSES);

export const TASK_FILTERS = ['today', 'overdue', 'upcoming', 'all'] as const;
export type TaskListFilter = (typeof TASK_FILTERS)[number];
export const taskListFilterSchema = z.enum(TASK_FILTERS);

export const createTaskInputSchema = z.object({
  type: taskTypeSchema,
  title: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  dueAt: z.number().int().positive(),
  assignedTo: z.string().optional(),
  relatedLeadId: z.string().nullable().optional(),
  relatedOrderId: z.string().nullable().optional(),
  relatedCustomerId: z.string().nullable().optional(),
});
export type CreateTaskInput = z.infer<typeof createTaskInputSchema>;

export const updateTaskInputSchema = z.object({
  type: taskTypeSchema.optional(),
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).nullable().optional(),
  dueAt: z.number().int().positive().optional(),
  relatedLeadId: z.string().nullable().optional(),
  relatedOrderId: z.string().nullable().optional(),
  relatedCustomerId: z.string().nullable().optional(),
});
export type UpdateTaskInput = z.infer<typeof updateTaskInputSchema>;

/** Allowed status transitions for tasks. */
const TASK_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  pending: ['done', 'cancelled', 'overdue'],
  overdue: ['done', 'cancelled'],
  done: [],
  cancelled: [],
};

export function canTransitionTask(from: TaskStatus, to: TaskStatus): boolean {
  return TASK_TRANSITIONS[from]?.includes(to) ?? false;
}
