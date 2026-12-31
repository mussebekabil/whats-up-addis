import bcrypt from 'bcrypt';
import {
  hashPassword as hashScrypt,
  verifyPassword as verifyScrypt,
} from 'better-auth/crypto';

// Legacy hashes (pre Better Auth) are bcrypt. Everything written from now on
// is scrypt (the Better Auth default).
const BCRYPT_PREFIX = /^\$2[aby]\$/;

export const isBcryptHash = (hash: string): boolean =>
  BCRYPT_PREFIX.test(hash);

/** Hash with the Better Auth default (scrypt). */
export const hashPassword = (password: string): Promise<string> =>
  hashScrypt(password);

/**
 * Verify against either hash format, chosen by prefix: bcrypt for
 * `$2a$`/`$2b$` hashes, scrypt for anything else.
 */
export const verifyPassword = async (
  hash: string,
  password: string
): Promise<boolean> => {
  if (isBcryptHash(hash)) {
    return bcrypt.compare(password, hash);
  }
  return verifyScrypt({ hash, password });
};
