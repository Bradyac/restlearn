/**
 * tasks.test.ts — Integration tests for the Tasks resource.
 *
 * Covered flows:
 *   - CRUD happy path (create, list, get, update, delete)
 *   - Pagination and status filtering
 *   - Auth enforcement (unauthenticated → 401)
 *   - Cross-user access → 404 (read) / 403 (write)
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createTestApp, cleanDatabase, registerAndLogin } from '../helpers/app.js';

let app: FastifyInstance;

beforeAll(async () => {
  app = await createTestApp();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await cleanDatabase();
});

// ── Auth enforcement ──────────────────────────────────────────────────────────

describe('Auth enforcement', () => {
  it('GET /tasks returns 401 without a token', async () => {
    const res = await app.inject({ method: 'GET', url: '/tasks' });
    expect(res.statusCode).toBe(401);
  });

  it('POST /tasks returns 401 without a token', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/tasks',
      payload: { title: 'No auth' },
    });
    expect(res.statusCode).toBe(401);
  });
});

// ── CRUD happy path ───────────────────────────────────────────────────────────

describe('Tasks CRUD', () => {
  let accessToken: string;

  beforeEach(async () => {
    ({ accessToken } = await registerAndLogin(app));
  });

  it('creates a task and returns 201 with the task object', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/tasks',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { title: 'Buy milk', description: 'Semi-skimmed', status: 'todo' },
    });

    expect(res.statusCode).toBe(201);
    const { task } = res.json<{ task: { id: string; title: string; status: string } }>();
    expect(task.title).toBe('Buy milk');
    expect(task.status).toBe('todo');
    expect(task.id).toBeDefined();
  });

  it('lists created tasks', async () => {
    // Create two tasks
    await app.inject({
      method: 'POST',
      url: '/tasks',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { title: 'Task A' },
    });
    await app.inject({
      method: 'POST',
      url: '/tasks',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { title: 'Task B', status: 'doing' },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/tasks',
      headers: { authorization: `Bearer ${accessToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{ data: { title: string }[]; pagination: { total: number } }>();
    expect(body.data).toHaveLength(2);
    expect(body.pagination.total).toBe(2);
  });

  it('filters tasks by status', async () => {
    await app.inject({
      method: 'POST',
      url: '/tasks',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { title: 'Todo task', status: 'todo' },
    });
    await app.inject({
      method: 'POST',
      url: '/tasks',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { title: 'Doing task', status: 'doing' },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/tasks?status=todo',
      headers: { authorization: `Bearer ${accessToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{ data: { status: string }[] }>();
    expect(body.data).toHaveLength(1);
    expect(body.data[0].status).toBe('todo');
  });

  it('paginates task results', async () => {
    // Create 5 tasks
    for (let i = 1; i <= 5; i++) {
      await app.inject({
        method: 'POST',
        url: '/tasks',
        headers: { authorization: `Bearer ${accessToken}` },
        payload: { title: `Task ${i}` },
      });
    }

    const res = await app.inject({
      method: 'GET',
      url: '/tasks?page=1&limit=2',
      headers: { authorization: `Bearer ${accessToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{ data: unknown[]; pagination: { total: number; totalPages: number } }>();
    expect(body.data).toHaveLength(2);
    expect(body.pagination.total).toBe(5);
    expect(body.pagination.totalPages).toBe(3);
  });

  it('gets a single task by id', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/tasks',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { title: 'Find me' },
    });
    const { task: created } = createRes.json<{ task: { id: string } }>();

    const res = await app.inject({
      method: 'GET',
      url: `/tasks/${created.id}`,
      headers: { authorization: `Bearer ${accessToken}` },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().task.title).toBe('Find me');
  });

  it('returns 404 for a non-existent task id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/tasks/00000000-0000-0000-0000-000000000000',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(res.statusCode).toBe(404);
  });

  it('updates a task title and status', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/tasks',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { title: 'Old title', status: 'todo' },
    });
    const { task: created } = createRes.json<{ task: { id: string } }>();

    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/tasks/${created.id}`,
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { title: 'New title', status: 'done' },
    });

    expect(patchRes.statusCode).toBe(200);
    const { task: updated } = patchRes.json<{ task: { title: string; status: string } }>();
    expect(updated.title).toBe('New title');
    expect(updated.status).toBe('done');
  });

  it('deletes a task and returns 204', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/tasks',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { title: 'Delete me' },
    });
    const { task: created } = createRes.json<{ task: { id: string } }>();

    const deleteRes = await app.inject({
      method: 'DELETE',
      url: `/tasks/${created.id}`,
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(deleteRes.statusCode).toBe(204);

    // Verify it's gone
    const getRes = await app.inject({
      method: 'GET',
      url: `/tasks/${created.id}`,
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(getRes.statusCode).toBe(404);
  });
});

// ── Cross-user access ─────────────────────────────────────────────────────────

describe('Cross-user access control', () => {
  it("returns 404 when reading another user's task (no ID leakage)", async () => {
    const alice = await registerAndLogin(app, 'alice@example.com');
    const bob = await registerAndLogin(app, 'bob@example.com');

    // Alice creates a task
    const createRes = await app.inject({
      method: 'POST',
      url: '/tasks',
      headers: { authorization: `Bearer ${alice.accessToken}` },
      payload: { title: "Alice's secret task" },
    });
    const { task } = createRes.json<{ task: { id: string } }>();

    // Bob tries to read it
    const res = await app.inject({
      method: 'GET',
      url: `/tasks/${task.id}`,
      headers: { authorization: `Bearer ${bob.accessToken}` },
    });
    expect(res.statusCode).toBe(404);
  });

  it("returns 403 when patching another user's task", async () => {
    const alice = await registerAndLogin(app, 'alice@example.com');
    const bob = await registerAndLogin(app, 'bob@example.com');

    const createRes = await app.inject({
      method: 'POST',
      url: '/tasks',
      headers: { authorization: `Bearer ${alice.accessToken}` },
      payload: { title: "Alice's task" },
    });
    const { task } = createRes.json<{ task: { id: string } }>();

    const res = await app.inject({
      method: 'PATCH',
      url: `/tasks/${task.id}`,
      headers: { authorization: `Bearer ${bob.accessToken}` },
      payload: { title: 'Hijacked' },
    });
    expect(res.statusCode).toBe(403);
  });

  it("returns 403 when deleting another user's task", async () => {
    const alice = await registerAndLogin(app, 'alice@example.com');
    const bob = await registerAndLogin(app, 'bob@example.com');

    const createRes = await app.inject({
      method: 'POST',
      url: '/tasks',
      headers: { authorization: `Bearer ${alice.accessToken}` },
      payload: { title: "Alice's task" },
    });
    const { task } = createRes.json<{ task: { id: string } }>();

    const res = await app.inject({
      method: 'DELETE',
      url: `/tasks/${task.id}`,
      headers: { authorization: `Bearer ${bob.accessToken}` },
    });
    expect(res.statusCode).toBe(403);
  });
});
