-- Better Auth foundation (WA000001-US1, subtask 01).
--
-- Adds the Better Auth tables, copies every row of the legacy "users" table
-- into the new "user" table (same ids, so all foreign keys stay valid),
-- creates one credential account per user from the existing bcrypt hash and
-- repoints every foreign key from "users" to "user".
--
-- Every statement is idempotent so the script can be re-run safely. The old
-- "users" table is kept untouched for rollback.
--
-- Rollback: repoint the foreign keys back to "users" (re-run the constraint
-- block with REFERENCES "users"("id")), then drop "session", "account",
-- "verification" and "user". "users" still holds the original bcrypt hashes
-- in password_hash. Users created after the migration exist only in "user",
-- so copy them back first if they must be kept.

-- CreateTable
CREATE TABLE IF NOT EXISTS "user" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "role" TEXT NOT NULL DEFAULT 'USER',
    "banned" BOOLEAN NOT NULL DEFAULT false,
    "ban_reason" TEXT,
    "ban_expires" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "session" (
    "id" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "user_id" TEXT NOT NULL,
    "impersonated_by" TEXT,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "account" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "access_token" TEXT,
    "refresh_token" TEXT,
    "id_token" TEXT,
    "access_token_expires_at" TIMESTAMP(3),
    "refresh_token_expires_at" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "legacy_password_hash" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "user_email_key" ON "user"("email");
CREATE UNIQUE INDEX IF NOT EXISTS "session_token_key" ON "session"("token");
CREATE INDEX IF NOT EXISTS "session_user_id_idx" ON "session"("user_id");
CREATE INDEX IF NOT EXISTS "account_user_id_idx" ON "account"("user_id");
CREATE INDEX IF NOT EXISTS "verification_identifier_idx" ON "verification"("identifier");

-- AddForeignKey (idempotent: drop then add)
ALTER TABLE "session" DROP CONSTRAINT IF EXISTS "session_user_id_fkey";
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "account" DROP CONSTRAINT IF EXISTS "account_user_id_fkey";
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Copy users, keeping id, email, name, role and timestamps. The role enum is
-- cast to its text form, so the values (USER, ORGANIZER, ...) are unchanged.
-- Better Auth looks users up by lower-cased email, so emails are lower-cased.
-- Rows already copied are skipped (re-runnable). If two legacy emails differ
-- only by case, the later one is skipped here and the foreign key repoint
-- below fails loudly instead of silently losing data.
INSERT INTO "user" ("id", "name", "email", "email_verified", "role", "banned", "created_at", "updated_at")
SELECT u."id", u."name", lower(u."email"), false, u."role"::text, false, u."created_at", u."updated_at"
FROM "users" u
ORDER BY u."created_at"
ON CONFLICT DO NOTHING;

-- One credential account per user, carrying the bcrypt hash. It is verified
-- as bcrypt on first sign-in and rewritten as scrypt. The original hash is
-- also kept in legacy_password_hash for rollback only.
INSERT INTO "account" ("id", "account_id", "provider_id", "user_id", "password", "legacy_password_hash", "created_at", "updated_at")
SELECT gen_random_uuid()::text, u."id", 'credential', u."id", u."password_hash", u."password_hash", u."created_at", u."updated_at"
FROM "users" u
WHERE EXISTS (SELECT 1 FROM "user" nu WHERE nu."id" = u."id")
  AND NOT EXISTS (
    SELECT 1 FROM "account" a
    WHERE a."user_id" = u."id" AND a."provider_id" = 'credential'
  );

-- Repoint every foreign key from "users" to "user" (same ids, same actions).
ALTER TABLE "events" DROP CONSTRAINT IF EXISTS "events_created_by_fkey";
ALTER TABLE "events" ADD CONSTRAINT "events_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "user_category_subscriptions" DROP CONSTRAINT IF EXISTS "user_category_subscriptions_user_id_fkey";
ALTER TABLE "user_category_subscriptions" ADD CONSTRAINT "user_category_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_notification_settings" DROP CONSTRAINT IF EXISTS "user_notification_settings_user_id_fkey";
ALTER TABLE "user_notification_settings" ADD CONSTRAINT "user_notification_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "comments" DROP CONSTRAINT IF EXISTS "comments_user_id_fkey";
ALTER TABLE "comments" ADD CONSTRAINT "comments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "comment_likes" DROP CONSTRAINT IF EXISTS "comment_likes_user_id_fkey";
ALTER TABLE "comment_likes" ADD CONSTRAINT "comment_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ratings" DROP CONSTRAINT IF EXISTS "ratings_user_id_fkey";
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "place_ratings" DROP CONSTRAINT IF EXISTS "place_ratings_user_id_fkey";
ALTER TABLE "place_ratings" ADD CONSTRAINT "place_ratings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "place_comments" DROP CONSTRAINT IF EXISTS "place_comments_user_id_fkey";
ALTER TABLE "place_comments" ADD CONSTRAINT "place_comments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "place_comment_likes" DROP CONSTRAINT IF EXISTS "place_comment_likes_user_id_fkey";
ALTER TABLE "place_comment_likes" ADD CONSTRAINT "place_comment_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
