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

/** Legacy roles whose bundle includes the event-poster permissions. */
const POSTER_IMPLYING_ROLES: string[] = [
  Roles.User,
  Roles.Organizer,
  Roles.Support,
  Roles.Moderator,
  Roles.Admin,
];

/** True when any held role effectively grants the event-poster bundle. */
export const hasEventPosting = (roles: string[]): boolean =>
  roles.some(
    (r) =>
      r === PermissionRoles.EventPoster || POSTER_IMPLYING_ROLES.includes(r)
  );

const withoutNoPermissions = (roles: string[]): string[] =>
  roles.filter((r) => r !== PermissionRoles.NoPermissions);

/**
 * Roles after toggling `role` for a person. Returns null when the change is not
 * possible: it would strip posting from an admin.
 * Turning event-poster off also removes the legacy roles that imply it
 * (a MODERATOR keeps approving via event-approver). A person left with no
 * roles gets the zero-permission role, so the role field is never empty;
 * that role is dropped again as soon as anything else is granted.
 */
export const toggleRoleList = (
  current: string[],
  role: string
): string[] | null => {
  const isPoster = role === PermissionRoles.EventPoster;
  const active = isPoster ? hasEventPosting(current) : current.includes(role);
  let next: string[];
  if (!active) {
    next = [...withoutNoPermissions(current), role];
  } else if (isPoster) {
    if (current.includes(Roles.Admin)) return null;
    next = current.filter(
      (r) => r !== role && !POSTER_IMPLYING_ROLES.includes(r)
    );
    if (
      current.includes(Roles.Moderator) &&
      !next.includes(PermissionRoles.EventApprover)
    ) {
      next.push(PermissionRoles.EventApprover);
    }
  } else {
    next = current.filter((r) => r !== role);
  }
  next = withoutNoPermissions(next);
  return next.length > 0 ? next : [PermissionRoles.NoPermissions];
};
