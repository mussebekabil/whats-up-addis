import bcrypt from 'bcrypt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Needs a PostgreSQL database with all migrations applied. Skipped when
// TEST_DATABASE_URL is unset.
const testDbUrl = process.env.TEST_DATABASE_URL;
const suite = testDbUrl ? describe : describe.skip;

const PASSWORD = 'legacy-password-1';
const ORIGIN = 'http://localhost:3000';

suite('sign-in with migrated (bcrypt) users', () => {
  type Db = typeof import('@whats-up-addis/database').prisma;
  let prisma: Db;
  let handler: (req: Request) => Promise<Response>;

  const signIn = (email: string, password: string) =>
    handler(
      new Request('http://localhost:3001/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: JSON.stringify({ email, password }),
      })
    );

  const credential = (userId: string) =>
    prisma.account.findFirstOrThrow({
      where: { userId, providerId: 'credential' },
    });

  beforeAll(async () => {
    process.env.DATABASE_URL = testDbUrl;
    process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret-1234';
    process.env.BETTER_AUTH_URL = 'http://localhost:3001';
    ({ prisma } = await import('@whats-up-addis/database'));
    ({
      auth: { handler },
    } = await import('../src/auth.js'));

    await prisma.user.deleteMany({ where: { id: { startsWith: 'si-' } } });
    const hash = await bcrypt.hash(PASSWORD, 10);
    for (const [id, role] of [
      ['si-org', 'ORGANIZER'],
      ['si-adm', 'ADMIN'],
    ]) {
      await prisma.user.create({
        data: {
          id,
          email: `${id}@example.com`,
          name: id,
          role,
          accounts: {
            create: {
              accountId: id,
              providerId: 'credential',
              password: hash,
              legacyPasswordHash: hash,
            },
          },
        },
      });
    }
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { startsWith: 'si-' } } });
    await prisma.$disconnect();
  });

  it('signs a migrated user in, keeps the role, and returns a bearer token', async () => {
    const res = await signIn('si-org@example.com', PASSWORD);
    expect(res.status).toBe(200);
    expect(res.headers.get('set-auth-token')).toBeTruthy();
    const body = (await res.json()) as {
      user: { id: string; role: string; password?: string };
    };
    expect(body.user.id).toBe('si-org');
    expect(body.user.role).toBe('ORGANIZER');
    expect(JSON.stringify(body)).not.toMatch(/\$2[ab]\$/);
  });

  it('rewrites the bcrypt hash as scrypt on first sign-in, keeps the legacy hash, and signs in again', async () => {
    const before = await credential('si-adm');
    expect(before.password).toMatch(/^\$2b\$/);

    expect((await signIn('si-adm@example.com', PASSWORD)).status).toBe(200);

    const after = await credential('si-adm');
    expect(after.password).not.toMatch(/^\$2[ab]\$/);
    expect(after.password).toContain(':'); // scrypt: salt:key
    expect(after.legacyPasswordHash).toBe(before.password);

    // Second sign-in verifies against scrypt and leaves the hash untouched.
    expect((await signIn('si-adm@example.com', PASSWORD)).status).toBe(200);
    expect((await credential('si-adm')).password).toBe(after.password);
  });

  it('rejects a wrong password without touching the stored hash', async () => {
    const before = await credential('si-org');
    const res = await signIn('si-org@example.com', 'not-the-password');
    expect(res.status).toBe(401);
    expect((await credential('si-org')).password).toBe(before.password);
  });
});
