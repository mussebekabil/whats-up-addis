import { describe, expect, it } from 'vitest';
import { hasRole, parseRoles } from '../src/utils/roles.js';

describe('role string helpers', () => {
  it('parses comma-separated roles', () => {
    expect(parseRoles('ADMIN, event-poster')).toEqual([
      'ADMIN',
      'event-poster',
    ]);
    expect(parseRoles(null)).toEqual([]);
  });

  it('matches any held role exactly', () => {
    expect(hasRole('ADMIN,event-poster', 'ADMIN')).toBe(true);
    expect(hasRole('event-poster', 'ADMIN')).toBe(false);
    expect(hasRole('NOT-ADMIN', 'ADMIN')).toBe(false);
    expect(hasRole(undefined, 'ADMIN')).toBe(false);
  });
});
