/**
 * tasks.service.ts — Business logic for the Tasks resource.
 *
 * All ownership checks (403) happen here. A task that doesn't belong to
 * the requesting user is treated as 404 on read operations to avoid leaking
 * whether the task exists at all.
 */
import { prisma } from '../../db/prisma.js';
import { ForbiddenError, NotFoundError } from '../../lib/errors.js';
import type { CreateTaskBody, UpdateTaskBody, ListTasksQuery, TaskStatus } from './tasks.schemas.js';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PaginatedTasks {
  data: Task[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface Task {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

// ── Service functions ─────────────────────────────────────────────────────────

export async function listTasks(userId: string, query: ListTasksQuery): Promise<PaginatedTasks> {
  const { page, limit, status } = query;
  const skip = (page - 1) * limit;

  const where = {
    userId,
    ...(status ? { status: status as TaskStatus } : {}),
  };

  const [tasks, total] = await prisma.$transaction([
    prisma.task.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.task.count({ where }),
  ]);

  return {
    data: tasks,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function createTask(userId: string, body: CreateTaskBody): Promise<Task> {
  return prisma.task.create({
    data: {
      userId,
      title: body.title,
      description: body.description ?? null,
      status: body.status ?? 'todo',
    },
  });
}

export async function getTask(userId: string, taskId: string): Promise<Task> {
  const task = await prisma.task.findUnique({ where: { id: taskId } });

  // Return 404 for both "not found" and "wrong user" to prevent ID enumeration
  if (!task || task.userId !== userId) {
    throw new NotFoundError('Task not found');
  }

  return task;
}

export async function updateTask(
  userId: string,
  taskId: string,
  body: UpdateTaskBody,
): Promise<Task> {
  const task = await prisma.task.findUnique({ where: { id: taskId } });

  if (!task) throw new NotFoundError('Task not found');
  // If the task exists but belongs to another user, we return 403 so admins
  // can diagnose cross-user access attempts without changing the 404 above.
  if (task.userId !== userId) throw new ForbiddenError('You do not own this task');

  return prisma.task.update({
    where: { id: taskId },
    data: {
      ...(body.title !== undefined && { title: body.title }),
      ...(body.description !== undefined && { description: body.description }),
      ...(body.status !== undefined && { status: body.status }),
    },
  });
}

export async function deleteTask(userId: string, taskId: string): Promise<void> {
  const task = await prisma.task.findUnique({ where: { id: taskId } });

  if (!task) throw new NotFoundError('Task not found');
  if (task.userId !== userId) throw new ForbiddenError('You do not own this task');

  await prisma.task.delete({ where: { id: taskId } });
}
