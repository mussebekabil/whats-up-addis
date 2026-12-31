import {
  PermissionRoles,
  rolePermissions,
  Roles,
} from '@whats-up-addis/shared';
import type { SessionUser } from './auth';

/** Roles that can be granted from the admin UI, in display order. */
export const GRANTABLE_ROLES: ReadonlyArray<{ value: string; label: string }> =
  [
    { value: PermissionRoles.EventPoster, label: 'Event poster' },
    { value: PermissionRoles.EventApprover, label: 'Event approver' },
    { value: PermissionRoles.EventManager, label: 'Event manager' },
    { value: Roles.Moderator, label: 'Moderator' },
    { value: Roles.Organizer, label: 'Organizer' },
    { value: Roles.Support, label: 'Support' },
    { value: Roles.Admin, label: 'Admin' },
  ];

/** Role field is comma-separated; never compare it with `===`. */
export const parseRoles = (role: string | null | undefined): string[] =>
  (role ?? '')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);

export const serializeRoles = (roles: string[]): string => roles.join(',');

export const hasRole = (
  user: Pick<SessionUser, 'role'> | null | undefined,
  role: string
): boolean => !!user && parseRoles(user.role).includes(role);

export const isAdmin = (user: Pick<SessionUser, 'role'> | null | undefined) =>
  hasRole(user, Roles.Admin);

/** True when any of the user's roles grants `action` on `resource`. */
export const can = (
  user: Pick<SessionUser, 'role'> | null | undefined,
  resource: string,
  action: string
): boolean =>
  !!user &&
  parseRoles(user.role).some((r) =>
    rolePermissions[r]?.[resource]?.includes(action)
  );
