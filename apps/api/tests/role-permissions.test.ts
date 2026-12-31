import { describe, expect, it } from 'vitest';
import { createAccessControl } from 'better-auth/plugins/access';
import { permissionStatements, rolePermissions } from '@whats-up-addis/shared';

const ac = createAccessControl(permissionStatements);
const can = (role: string, resource: string, action: string) =>
  ac
    .newRole(rolePermissions[role] as never)
    .authorize({ [resource]: [action] } as never).success;

describe('role bundle mapping', () => {
  const poster = ['create', 'update-own', 'delete-own'];

  it.each(['USER', 'ORGANIZER', 'SUPPORT', 'event-poster'])(
    '%s can only post and edit/delete own events',
    (role) => {
      for (const action of poster)
        expect(can(role, 'event', action)).toBe(true);
      for (const action of ['approve', 'reject', 'manage'])
        expect(can(role, 'event', action)).toBe(false);
      expect(can(role, 'crawler', 'manage')).toBe(false);
    }
  );

  it('MODERATOR is poster + approver, but cannot manage', () => {
    for (const action of [...poster, 'approve', 'reject'])
      expect(can('MODERATOR', 'event', action)).toBe(true);
    expect(can('MODERATOR', 'event', 'manage')).toBe(false);
  });

  it('event-approver can only approve and reject', () => {
    expect(can('event-approver', 'event', 'approve')).toBe(true);
    expect(can('event-approver', 'event', 'reject')).toBe(true);
    expect(can('event-approver', 'event', 'create')).toBe(false);
    expect(can('event-approver', 'event', 'manage')).toBe(false);
  });

  it('event-manager can only manage', () => {
    expect(can('event-manager', 'event', 'manage')).toBe(true);
    expect(can('event-manager', 'event', 'create')).toBe(false);
    expect(can('event-manager', 'event', 'approve')).toBe(false);
  });

  it('no-permissions grants nothing at all', () => {
    for (const action of permissionStatements.event)
      expect(can('no-permissions', 'event', action)).toBe(false);
    expect(can('no-permissions', 'crawler', 'manage')).toBe(false);
  });

  it('ADMIN has every event action and crawler management', () => {
    for (const action of permissionStatements.event)
      expect(can('ADMIN', 'event', action)).toBe(true);
    expect(can('ADMIN', 'crawler', 'manage')).toBe(true);
  });
});
