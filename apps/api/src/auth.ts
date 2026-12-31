import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { config } from 'dotenv';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { createAuthMiddleware } from 'better-auth/api';
import { admin, bearer } from 'better-auth/plugins';
import { adminAc, defaultStatements } from 'better-auth/plugins/admin/access';
import { createAccessControl } from 'better-auth/plugins/access';
import { permissionStatements, rolePermissions } from '@whats-up-addis/shared';
import { prisma } from '@whats-up-addis/database';
import {
  hashPassword,
  isBcryptHash,
  verifyPassword,
} from './utils/password.js';

// ES imports are hoisted, so index.ts loads .env after this module is
// evaluated. Better Auth reads its secret at construction time, so load the
// env here as well (idempotent, does not override existing variables).
const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: join(__dirname, '../../../.env') });

// Access control: Better Auth's own `user`/`session` statements plus the
// event/crawler statements from packages/shared. Role bundles live in shared
// (`rolePermissions`); ADMIN also gets Better Auth's user administration.
const ac = createAccessControl({
  ...defaultStatements,
  event: permissionStatements.event,
  crawler: permissionStatements.crawler,
});

export const accessRoles = Object.fromEntries(
  Object.entries(rolePermissions).map(([name, statements]) => [
    name,
    ac.newRole({
      ...(name === 'ADMIN' ? adminAc.statements : {}),
      ...statements,
    }),
  ])
);

const DEFAULT_WEB_ORIGIN = 'http://localhost:3000';

const trustedOrigins = (
  process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? DEFAULT_WEB_ORIGIN
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const auth = betterAuth({
  appName: "What's Up Addis",
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL:
    process.env.BETTER_AUTH_URL ??
    process.env.API_URL ??
    `http://localhost:${process.env.API_PORT ?? 3001}`,
  trustedOrigins,
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    password: {
      hash: hashPassword,
      // Existing users still have bcrypt hashes; accept both formats.
      verify: ({ hash, password }) => verifyPassword(hash, password),
    },
  },
  plugins: [
    // Role names are stored as-is (USER, ORGANIZER, ..., ADMIN, plus the
    // fine-grained event-poster/event-approver/event-manager). A user may hold
    // several roles, comma-separated in the role field.
    admin({
      ac,
      roles: accessRoles,
      defaultRole: 'USER',
      adminRoles: ['ADMIN'],
    }),
    bearer(),
  ],
  hooks: {
    // Better Auth has no rehash-on-login hook. A sign-in only succeeds after
    // `verify` passed, so when the stored hash is still bcrypt we can safely
    // rewrite it as scrypt from the password just submitted. The original
    // bcrypt hash stays in account.legacy_password_hash for rollback.
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== '/sign-in/email') return;

      const userId = ctx.context.newSession?.user.id;
      const password = (ctx.body as { password?: unknown } | undefined)
        ?.password;
      if (!userId || typeof password !== 'string') return;

      const accounts = await ctx.context.internalAdapter.findAccounts(userId);
      const credential = accounts.find((a) => a.providerId === 'credential');
      if (!credential?.password || !isBcryptHash(credential.password)) return;

      await ctx.context.internalAdapter.updateAccount(credential.id, {
        password: await hashPassword(password),
      });
    }),
  },
});
