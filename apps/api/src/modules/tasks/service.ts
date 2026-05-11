import { eq } from 'drizzle-orm';
import { users, type TaskInsert } from '@crm/db';
import { newId } from '@crm/shared/utils/ulid';
import { canTransitionTask, type CreateTaskInput, type UpdateTaskInput, type TaskStatus } from '@crm/shared';
import { BadRequestError, NotFoundError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';
import type { AppDb } from '../../lib/db.js';
import type { CloudflareBindings } from '../../env.js';
import { listScope, assertCanMutateTask, assertCanViewTask, assertCanTransitionTask } from './access.js';
import type { createTasksRepo } from './repo.js';
import type { createNotificationsRepo } from '../notifications/repo.js';

export interface TasksServiceDeps {
  repo: ReturnType<typeof createTasksRepo>;
  db: AppDb;
  actor: AuthedUser;
}

export async function listTasksService(
  deps: TasksServiceDeps,
  opts: {
    filter?: string;
    assignedTo?: string;
    status?: string;
    type?: string;
    branchId?: string;
    relatedLeadId?: string;
    relatedOrderId?: string;
  },
) {
  const scope = listScope(deps.actor);

  // Resolve effective filters (RBAC scope takes priority for assignedTo/branchId for sale/admin)
  const effectiveAssignedTo = scope.assignedTo ?? opts.assignedTo;
  const effectiveBranchId = scope.branchId ?? opts.branchId;

  return deps.repo.listTasks({
    filter: (opts.filter as any) ?? 'all',
    assignedTo: effectiveAssignedTo,
    branchId: effectiveBranchId,
    status: opts.status,
    type: opts.type,
    relatedLeadId: opts.relatedLeadId,
    relatedOrderId: opts.relatedOrderId,
  });
}

export async function getTaskService(deps: TasksServiceDeps, id: string) {
  const task = await deps.repo.getById(id);
  if (!task) throw new NotFoundError('Task not found');
  assertCanViewTask(deps.actor, task);
  return task;
}

export async function createTaskService(deps: TasksServiceDeps, input: CreateTaskInput) {
  const now = Date.now();
  const actor = deps.actor;

  // Resolve assignedTo
  let assignedTo: string;
  if (actor.role === 'sale') {
    // sale always assigns to self
    assignedTo = actor.id;
  } else if (input.assignedTo) {
    assignedTo = input.assignedTo;
  } else {
    assignedTo = actor.id;
  }

  // Load assignee to snapshot branchId
  const assignee = await deps.db.query.users.findFirst({ where: eq(users.id, assignedTo) });
  if (!assignee) throw new NotFoundError('Assignee not found');
  if (!assignee.active) throw new BadRequestError('Assignee is not active');

  // Admin can only assign to users in own branch
  if (actor.role === 'admin' && assignee.branchId !== actor.branchId) {
    throw new BadRequestError('Cannot assign task to user in a different branch');
  }

  const id = newId();
  const insertRow: TaskInsert = {
    id,
    type: input.type,
    title: input.title,
    description: input.description ?? null,
    status: 'pending',
    dueAt: input.dueAt,
    assignedTo,
    relatedLeadId: input.relatedLeadId ?? null,
    relatedOrderId: input.relatedOrderId ?? null,
    relatedCustomerId: input.relatedCustomerId ?? null,
    branchId: assignee.branchId ?? null,
    notifiedAt: null,
    doneAt: null,
    cancelledAt: null,
    createdBy: actor.id,
    createdAt: now,
    updatedAt: now,
  };

  return deps.repo.create(insertRow);
}

export async function updateTaskService(
  deps: TasksServiceDeps,
  id: string,
  input: UpdateTaskInput,
) {
  const task = await deps.repo.getById(id);
  if (!task) throw new NotFoundError('Task not found');
  assertCanMutateTask(deps.actor, task);

  if (task.status !== 'pending' && task.status !== 'overdue') {
    throw new BadRequestError(`Cannot update task in status "${task.status}"`);
  }

  const patch: Record<string, unknown> = { updatedAt: Date.now() };
  if (input.type !== undefined) patch.type = input.type;
  if (input.title !== undefined) patch.title = input.title;
  if (input.description !== undefined) patch.description = input.description;
  if (input.dueAt !== undefined) patch.dueAt = input.dueAt;
  if (input.relatedLeadId !== undefined) patch.relatedLeadId = input.relatedLeadId;
  if (input.relatedOrderId !== undefined) patch.relatedOrderId = input.relatedOrderId;
  if (input.relatedCustomerId !== undefined) patch.relatedCustomerId = input.relatedCustomerId;

  await deps.repo.update(id, patch);
  return deps.repo.getById(id);
}

export async function completeTaskService(deps: TasksServiceDeps, id: string) {
  const task = await deps.repo.getById(id);
  if (!task) throw new NotFoundError('Task not found');
  assertCanTransitionTask(deps.actor, task);

  if (!canTransitionTask(task.status as TaskStatus, 'done')) {
    throw new BadRequestError(`Cannot complete task in status "${task.status}"`);
  }

  const now = Date.now();
  await deps.repo.update(id, { status: 'done', doneAt: now, updatedAt: now });
  return deps.repo.getById(id);
}

export async function cancelTaskService(deps: TasksServiceDeps, id: string) {
  const task = await deps.repo.getById(id);
  if (!task) throw new NotFoundError('Task not found');
  assertCanMutateTask(deps.actor, task);

  if (!canTransitionTask(task.status as TaskStatus, 'cancelled')) {
    throw new BadRequestError(`Cannot cancel task in status "${task.status}"`);
  }

  const now = Date.now();
  await deps.repo.update(id, { status: 'cancelled', cancelledAt: now, updatedAt: now });
  return deps.repo.getById(id);
}

export async function deleteTaskService(deps: TasksServiceDeps, id: string) {
  const task = await deps.repo.getById(id);
  if (!task) throw new NotFoundError('Task not found');
  assertCanMutateTask(deps.actor, task);

  if (task.status !== 'pending') {
    throw new BadRequestError('Can only delete tasks in pending status');
  }

  await deps.repo.delete(id);
}

/** Cron: mark pending tasks past dueAt as overdue. Returns count. */
export async function markOverdueTasksService(
  deps: { repo: ReturnType<typeof createTasksRepo> },
  now: number,
): Promise<number> {
  return deps.repo.markOverdueTasks(now);
}

/** Cron: enqueue 1h reminders for pending tasks due soon. Returns count enqueued. */
export async function enqueueTaskRemindersService(
  deps: {
    repo: ReturnType<typeof createTasksRepo>;
    notificationsRepo: ReturnType<typeof createNotificationsRepo>;
  },
  now: number,
): Promise<number> {
  const due = await deps.repo.selectDueReminders(now);
  if (!due.length) return 0;

  const notifiedIds: string[] = [];

  for (const row of due) {
    // Always mark notifiedAt to avoid retry loops, even if no telegram
    notifiedIds.push(row.id);

    if (row.telegramChatId) {
      await deps.notificationsRepo.insert({
        type: 'task_reminder',
        targetChatId: row.telegramChatId,
        targetUserId: row.assignedTo,
        payload: JSON.stringify({
          title: row.title,
          type: row.type,
          dueAt: row.dueAt,
        }),
        targetThreadId: row.branchTopicId ?? null,
      });
    }
  }

  if (notifiedIds.length) {
    await deps.repo.markNotified(notifiedIds, now);
  }

  return notifiedIds.length;
}
