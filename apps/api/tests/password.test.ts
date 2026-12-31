import bcrypt from 'bcrypt';
import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  isBcryptHash,
  verifyPassword,
} from '../src/utils/password.js';

describe('password hashing', () => {
  it('detects bcrypt hashes by prefix', () => {
    expect(isBcryptHash('$2b$10$abcdefghijklmnopqrstuv')).toBe(true);
    expect(isBcryptHash('$2a$10$abcdefghijklmnopqrstuv')).toBe(true);
    expect(isBcryptHash('c2FsdA:a2V5')).toBe(false);
  });

  it('verifies a legacy bcrypt hash', async () => {
    const hash = await bcrypt.hash('correct horse', 10);
    expect(await verifyPassword(hash, 'correct horse')).toBe(true);
    expect(await verifyPassword(hash, 'wrong')).toBe(false);
  });

  it('hashes new passwords as scrypt and verifies them', async () => {
    const hash = await hashPassword('correct horse');
    expect(isBcryptHash(hash)).toBe(false);
    expect(await verifyPassword(hash, 'correct horse')).toBe(true);
    expect(await verifyPassword(hash, 'wrong')).toBe(false);
  });
});
