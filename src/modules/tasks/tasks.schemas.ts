/**
 * tasks.schemas.ts — Zod schemas + Fastify JSON schemas for the Tasks resource.
 */
import { z } from 'zod';

// ── Enums ─────────────────────────────────────────────────────────────────────

export const TaskStatusEnum = z.enum(['todo', 'doing', 'done']);
export type TaskStatus = z.infer<typeof TaskStatusEnum>;

// ── Create ────────────────────────────────────────────────────────────────────

export const CreateTaskBodySchema = z.object({
  title: z.string().min(1, 'Title is required').max(200, 'Title must be at most 200 characters'),
  description: z.string().max(2000).optional(),
  status: TaskStatusEnum.optional().default('todo'),
});

export type CreateTaskBody = z.infer<typeof CreateTaskBodySchema>;

// ── Update (PATCH — all fields optional) ─────────────────────────────────────

export const UpdateTaskBodySchema = z
  .object({
    title: z.string().min(1).max(200).optional(),
    description: z.string().max(2000).nullable().optional(),
    status: TaskStatusEnum.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'At least one field must be provided' });

export type UpdateTaskBody = z.infer<typeof UpdateTaskBodySchema>;

// ── Query params for GET /tasks ───────────────────────────────────────────────

export const ListTasksQuerySchema = z.object({
  status: TaskStatusEnum.optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListTasksQuery = z.infer<typeof ListTasksQuerySchema>;

// ── Fastify JSON Schemas ──────────────────────────────────────────────────────

export const createTaskJsonSchema = {
  body: {
    type: 'object',
    required: ['title'],
    properties: {
      title: { type: 'string', minLength: 1, maxLength: 200 },
      description: { type: 'string', maxLength: 2000 },
      status: { type: 'string', enum: ['todo', 'doing', 'done'] },
    },
    additionalProperties: false,
  },
};

export const updateTaskJsonSchema = {
  body: {
    type: 'object',
    properties: {
      title: { type: 'string', minLength: 1, maxLength: 200 },
      description: { type: ['string', 'null'], maxLength: 2000 },
      status: { type: 'string', enum: ['todo', 'doing', 'done'] },
    },
    additionalProperties: false,
  },
};

export const listTasksJsonSchema = {
  querystring: {
    type: 'object',
    properties: {
      status: { type: 'string', enum: ['todo', 'doing', 'done'] },
      page: { type: 'integer', minimum: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
    },
    additionalProperties: false,
  },
};
