import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Needs a PostgreSQL database with all migrations applied. Skipped when
// TEST_DATABASE_URL is unset.
const testDbUrl = process.env.TEST_DATABASE_URL;
const suite = testDbUrl ? describe : describe.skip;

const PASSWORD = 'permissions-test-1';
const ORIGIN = 'http://localhost:3000';

suite('route permission enforcement (401 / 403)', () => {
  type Db = typeof import('@whats-up-addis/database').prisma;
  let prisma: Db;
  let server: Server;
  let baseUrl: string;
  const tokens: Record<string, string> = {};

  const call = (method: string, path: string, who?: string, body?: unknown) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(who ? { authorization: `Bearer ${tokens[who]}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const setRole = (id: string, role: string) =>
    prisma.user.update({ where: { id }, data: { role } });

  const newEvent = (overrides: Record<string, unknown> = {}) => ({
    title: 'Permission test event',
    description: 'An event created by the permission tests',
    startDate: new Date(Date.now() + 86_400_000).toISOString(),
    location: 'Addis Ababa',
    categoryId: categoryId,
    ...overrides,
  });

  let categoryId: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = testDbUrl;
    process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret-1234';
    process.env.BETTER_AUTH_URL = 'http://localhost:3001';
    ({ prisma } = await import('@whats-up-addis/database'));
    const { auth } = await import('../src/auth.js');
    const { hashPassword } = await import('../src/utils/password.js');
    const express = (await import('express')).default;
    const { default: eventRoutes } = await import(
      '../src/routes/event.routes.js'
    );
    const { default: adminRoutes } = await import(
      '../src/routes/admin.routes.js'
    );
    const { errorHandler } = await import('../src/middleware/error-handler.js');

    const app = express();
    app.use(express.json());
    app.use('/api/events', eventRoutes);
    app.use('/api/admin', adminRoutes);
    app.use(errorHandler);
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    await prisma.event.deleteMany({
      where: { createdBy: { startsWith: 'pm-' } },
    });
    await prisma.user.deleteMany({ where: { id: { startsWith: 'pm-' } } });
    const category = await prisma.category.upsert({
      where: { slug: 'pm-test' },
      update: {},
      create: { name: 'PM test', slug: 'pm-test' },
    });
    categoryId = category.id;

    const hash = await hashPassword(PASSWORD);
    for (const [id, role] of [
      ['pm-poster', 'USER'],
      ['pm-other', 'USER'],
      ['pm-mod', 'MODERATOR'],
      ['pm-admin', 'ADMIN'],
      ['pm-noperm', 'event-approver'],
      ['pm-manager', 'event-manager'],
    ]) {
      await prisma.user.create({
        data: {
          id,
          email: `${id}@example.com`,
          name: id,
          role,
          accounts: {
            create: { accountId: id, providerId: 'credential', password: hash },
          },
        },
      });
      const res = await auth.handler(
        new Request('http://localhost:3001/api/auth/sign-in/email', {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: ORIGIN },
          body: JSON.stringify({
            email: `${id}@example.com`,
            password: PASSWORD,
          }),
        })
      );
      tokens[id] = res.headers.get('set-auth-token') as string;
      expect(tokens[id]).toBeTruthy();
    }
  });

  afterAll(async () => {
    await prisma.event.deleteMany({
      where: { createdBy: { startsWith: 'pm-' } },
    });
    await prisma.user.deleteMany({ where: { id: { startsWith: 'pm-' } } });
    await prisma.category.deleteMany({ where: { slug: 'pm-test' } });
    await prisma.$disconnect();
    await new Promise((r) => server?.close(r));
  });

  describe('401 when not signed in', () => {
    it.each([
      ['POST', '/api/events'],
      ['PUT', '/api/events/x'],
      ['DELETE', '/api/events/x'],
      ['GET', '/api/admin/events'],
      ['PATCH', '/api/admin/events/x/status'],
      ['GET', '/api/admin/crawler/sources'],
    ])('%s %s', async (method, path) => {
      const res = await call(
        method,
        path,
        undefined,
        method === 'GET' ? undefined : {}
      );
      expect(res.status).toBe(401);
      expect(((await res.json()) as { message: string }).message).toMatch(
        /sign in/i
      );
    });

    it('rejects an invalid bearer token', async () => {
      tokens['bogus'] = 'not-a-real-token';
      expect((await call('POST', '/api/events', 'bogus', {})).status).toBe(401);
    });
  });

  describe('403 without the required permission', () => {
    it('refuses posting without event:create, naming the permission', async () => {
      const res = await call('POST', '/api/events', 'pm-noperm', newEvent());
      expect(res.status).toBe(403);
      expect(((await res.json()) as { message: string }).message).toContain(
        'event:create'
      );
    });

    it('refuses approving without event:approve and leaves the event unchanged', async () => {
      const event = await prisma.event.create({
        data: {
          ...(newEvent() as object),
          startDate: new Date(Date.now() + 86_400_000),
          createdBy: 'pm-poster',
          source: 'manual',
        } as never,
      });
      for (const status of ['ACCEPTED', 'REJECTED'] as const) {
        const res = await call(
          'PATCH',
          `/api/admin/events/${event.id}/status`,
          'pm-poster',
          { status }
        );
        expect(res.status).toBe(403);
        expect(((await res.json()) as { message: string }).message).toContain(
          status === 'ACCEPTED' ? 'event:approve' : 'event:reject'
        );
      }
      const after = await prisma.event.findUniqueOrThrow({
        where: { id: event.id },
      });
      expect(after.status).toBe(event.status);
    });

    it('refuses the admin event list and crawler routes', async () => {
      expect((await call('GET', '/api/admin/events', 'pm-poster')).status).toBe(
        403
      );
      expect(
        (await call('GET', '/api/admin/crawler/sources', 'pm-mod')).status
      ).toBe(403);
    });

    it("refuses editing and deleting someone else's event", async () => {
      const created = await call(
        'POST',
        '/api/events',
        'pm-poster',
        newEvent()
      );
      expect(created.status).toBe(201);
      const { id } = (await created.json()) as { id: string };

      expect(
        (
          await call('PUT', `/api/events/${id}`, 'pm-other', {
            title: 'hijack',
          })
        ).status
      ).toBe(403);
      expect(
        (await call('DELETE', `/api/events/${id}`, 'pm-other')).status
      ).toBe(403);
      const still = await prisma.event.findUniqueOrThrow({ where: { id } });
      expect(still.title).toBe('Permission test event');
    });
  });

  describe('allowed paths', () => {
    it('lets a poster create, edit and delete their own event', async () => {
      const created = await call(
        'POST',
        '/api/events',
        'pm-poster',
        newEvent()
      );
      expect(created.status).toBe(201);
      const { id } = (await created.json()) as { id: string };
      expect(
        (await call('PUT', `/api/events/${id}`, 'pm-poster', { title: 'new' }))
          .status
      ).toBe(200);
      expect(
        (await call('DELETE', `/api/events/${id}`, 'pm-poster')).status
      ).toBe(200);
    });

    it('lets event:manage edit and delete any event', async () => {
      const created = await call(
        'POST',
        '/api/events',
        'pm-poster',
        newEvent()
      );
      const { id } = (await created.json()) as { id: string };
      expect(
        (await call('PUT', `/api/events/${id}`, 'pm-manager', { title: 'mgr' }))
          .status
      ).toBe(200);
      expect(
        (await call('DELETE', `/api/events/${id}`, 'pm-manager')).status
      ).toBe(200);
    });

    it('moderator approves and rejects; admin reaches crawler routes', async () => {
      const event = await prisma.event.create({
        data: {
          ...(newEvent() as object),
          startDate: new Date(Date.now() + 86_400_000),
          createdBy: 'pm-poster',
          source: 'manual',
        } as never,
      });
      const path = `/api/admin/events/${event.id}/status`;
      expect(
        (await call('PATCH', path, 'pm-mod', { status: 'ACCEPTED' })).status
      ).toBe(200);
      expect(
        (await call('PATCH', path, 'pm-mod', { status: 'REJECTED' })).status
      ).toBe(200);
      expect((await call('GET', '/api/admin/events', 'pm-mod')).status).toBe(
        200
      );
      expect(
        (await call('GET', '/api/admin/crawler/sources', 'pm-admin')).status
      ).toBe(200);
    });
  });

  describe('permission changes apply on the next request', () => {
    it('refuses posting right after the admin removes the poster role', async () => {
      await setRole('pm-poster', 'USER');
      expect(
        (await call('POST', '/api/events', 'pm-poster', newEvent())).status
      ).toBe(201);

      // Same session token, role replaced in the database.
      await setRole('pm-poster', 'event-approver');
      const res = await call('POST', '/api/events', 'pm-poster', newEvent());
      expect(res.status).toBe(403);

      // Granting several roles at once (comma-separated) works too.
      await setRole('pm-poster', 'event-approver,event-poster');
      expect(
        (await call('POST', '/api/events', 'pm-poster', newEvent())).status
      ).toBe(201);
      await setRole('pm-poster', 'USER');
    });

    it('refuses posting once the person is given the no-permissions role', async () => {
      await setRole('pm-poster', 'USER');
      expect(
        (await call('POST', '/api/events', 'pm-poster', newEvent())).status
      ).toBe(201);

      await setRole('pm-poster', 'no-permissions');
      const res = await call('POST', '/api/events', 'pm-poster', newEvent());
      expect(res.status).toBe(403);
      await setRole('pm-poster', 'USER');
    });
  });
});
