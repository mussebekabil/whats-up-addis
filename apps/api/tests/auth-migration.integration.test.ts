import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcrypt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Needs a PostgreSQL database with all migrations applied (including
// 20261231100000_add_better_auth). Skipped when TEST_DATABASE_URL is unset.
//   TEST_DATABASE_URL=postgresql://... pnpm -F @whats-up-addis/api test
const testDbUrl = process.env.TEST_DATABASE_URL;
const suite = testDbUrl ? describe : describe.skip;

const here = dirname(fileURLToPath(import.meta.url));
const migrationSql = readFileSync(
  join(
    here,
    '../../../packages/database/prisma/migrations/20261231100000_add_better_auth/migration.sql'
  ),
  'utf8'
);

// Statements the migration needs to run again: split on `;` at line end.
const statements = migrationSql
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n')
  .split(/;\s*(?:\n|$)/)
  .map((s) => s.trim())
  .filter(Boolean);

const PASSWORD = 'legacy-password-1';
const legacyUsers = [
  { id: 'mig-user', email: 'Mig.User@Example.com', role: 'USER' },
  { id: 'mig-org', email: 'mig.org@example.com', role: 'ORGANIZER' },
  { id: 'mig-mod', email: 'mig.mod@example.com', role: 'MODERATOR' },
  { id: 'mig-sup', email: 'mig.sup@example.com', role: 'SUPPORT' },
  { id: 'mig-adm', email: 'mig.adm@example.com', role: 'ADMIN' },
];

suite('legacy user migration', () => {
  type Db = typeof import('@whats-up-addis/database').prisma;
  let prisma: Db;
  let bcryptHash: string;

  const runMigration = async () => {
    for (const statement of statements) {
      await prisma.$executeRawUnsafe(statement);
    }
  };

  const cleanup = async () => {
    const ids = legacyUsers.map((u) => `'${u.id}'`).join(',');
    await prisma.$executeRawUnsafe(`DELETE FROM "user" WHERE id IN (${ids})`);
    await prisma.$executeRawUnsafe(`DELETE FROM "users" WHERE id IN (${ids})`);
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = testDbUrl;
    ({ prisma } = await import('@whats-up-addis/database'));
    bcryptHash = await bcrypt.hash(PASSWORD, 10);
    await cleanup();
    for (const u of legacyUsers) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO "users" (id, email, password_hash, name, role, updated_at)
         VALUES ($1, $2, $3, $4, $5::"Role", now())`,
        u.id,
        u.email,
        bcryptHash,
        u.id,
        u.role
      );
    }
  });

  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('copies users with the same ids and roles, and a credential account', async () => {
    await runMigration();

    for (const u of legacyUsers) {
      const user = await prisma.user.findUnique({
        where: { id: u.id },
        include: { accounts: true },
      });
      expect(user?.role).toBe(u.role);
      expect(user?.email).toBe(u.email.toLowerCase());
      expect(user?.accounts).toHaveLength(1);
      expect(user?.accounts[0]).toMatchObject({
        providerId: 'credential',
        password: bcryptHash,
        legacyPasswordHash: bcryptHash,
      });
    }
  });

  it('is idempotent and does not duplicate rows', async () => {
    await runMigration();
    await runMigration();

    const ids = legacyUsers.map((u) => u.id);
    expect(await prisma.user.count({ where: { id: { in: ids } } })).toBe(
      ids.length
    );
    expect(
      await prisma.account.count({ where: { userId: { in: ids } } })
    ).toBe(ids.length);
  });

  it('points every foreign key at the new user table', async () => {
    const rows = await prisma.$queryRawUnsafe<{ target: string }[]>(
      `SELECT confrelid::regclass::text AS target
       FROM pg_constraint
       WHERE contype = 'f'
         AND conname IN (
           'events_created_by_fkey', 'comments_user_id_fkey',
           'comment_likes_user_id_fkey', 'ratings_user_id_fkey',
           'user_category_subscriptions_user_id_fkey',
           'user_notification_settings_user_id_fkey',
           'place_ratings_user_id_fkey', 'place_comments_user_id_fkey',
           'place_comment_likes_user_id_fkey'
         )`
    );
    expect(rows).toHaveLength(9);
    expect(rows.every((r) => r.target === '"user"')).toBe(true);
  });
});
