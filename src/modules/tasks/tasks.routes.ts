/**
 * tasks.routes.ts — Route definitions for the Tasks resource.
 *
 * All routes require authentication via the `authenticate` preHandler.
 * Handlers are intentionally thin: validate → call service → return.
 */
import type { FastifyInstance } from 'fastify';
import {
  CreateTaskBodySchema,
  UpdateTaskBodySchema,
  ListTasksQuerySchema,
  createTaskJsonSchema,
  updateTaskJsonSchema,
  listTasksJsonSchema,
} from './tasks.schemas.js';
import * as tasksService from './tasks.service.js';
import { ValidationError } from '../../lib/errors.js';

export async function tasksRoutes(app: FastifyInstance) {
  // All task routes require a valid access token
  const preHandler = [app.authenticate];

  // GET /tasks?status=todo&page=1&limit=20
  app.get('/', { schema: listTasksJsonSchema, preHandler }, async (req, reply) => {
    const query = ListTasksQuerySchema.safeParse(req.query);
    if (!query.success) throw new ValidationError(query.error.issues[0]?.message);

    const result = await tasksService.listTasks(req.user.sub, query.data);
    return reply.send(result);
  });

  // POST /tasks
  app.post('/', { schema: createTaskJsonSchema, preHandler }, async (req, reply) => {
    const body = CreateTaskBodySchema.safeParse(req.body);
    if (!body.success) throw new ValidationError(body.error.issues[0]?.message);

    const task = await tasksService.createTask(req.user.sub, body.data);
    return reply.status(201).send({ task });
  });

  // GET /tasks/:id
  app.get('/:id', { preHandler }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const task = await tasksService.getTask(req.user.sub, id);
    return reply.send({ task });
  });

  // PATCH /tasks/:id
  app.patch('/:id', { schema: updateTaskJsonSchema, preHandler }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = UpdateTaskBodySchema.safeParse(req.body);
    if (!body.success) throw new ValidationError(body.error.issues[0]?.message);

    const task = await tasksService.updateTask(req.user.sub, id, body.data);
    return reply.send({ task });
  });

  // DELETE /tasks/:id
  app.delete('/:id', { preHandler }, async (req, reply) => {
    const { id } = req.params as { id: string };
    await tasksService.deleteTask(req.user.sub, id);
    return reply.status(204).send();
  });
}
