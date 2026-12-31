/**
 * Access-control model shared by the API (and later the web app).
 *
 * Plain data only, so this package does not depend on Better Auth. The API
 * feeds these statements/bundles into the Better Auth admin plugin
 * (`apps/api/src/auth.ts`).
 */

export const EventActions = {
  Create: 'create',
  UpdateOwn: 'update-own',
  DeleteOwn: 'delete-own',
  Approve: 'approve',
  Reject: 'reject',
  Manage: 'manage',
} as const;

export type EventAction = (typeof EventActions)[keyof typeof EventActions];

/** Fine-grained, individually grantable roles. */
export const PermissionRoles = {
  EventPoster: 'event-poster',
  EventApprover: 'event-approver',
  EventManager: 'event-manager',
  /** Holds no permissions: lets an admin take posting away from a person. */
  NoPermissions: 'no-permissions',
} as const;

/** Resources and the actions they support. */
export const permissionStatements = {
  event: Object.values(EventActions),
  // Crawler administration (ADMIN only).
  crawler: ['manage'],
} as const;

export type PermissionResource = keyof typeof permissionStatements;

export type PermissionStatements = {
  [R in PermissionResource]?: readonly string[];
};

export const eventPosterPermissions = {
  event: [EventActions.Create, EventActions.UpdateOwn, EventActions.DeleteOwn],
} as const;

export const eventApproverPermissions = {
  event: [EventActions.Approve, EventActions.Reject],
} as const;

export const eventManagerPermissions = {
  event: [EventActions.Manage],
} as const;

const merge = (...parts: PermissionStatements[]): Record<string, string[]> => {
  const out: Record<string, Set<string>> = {};
  for (const part of parts) {
    for (const [resource, actions] of Object.entries(part)) {
      out[resource] ??= new Set();
      for (const action of actions ?? []) out[resource].add(action);
    }
  }
  return Object.fromEntries(
    Object.entries(out).map(([resource, set]) => [resource, [...set]])
  );
};

/**
 * Permission bundle per role name. Existing roles map onto the fine-grained
 * ones. ADMIN additionally gets user administration, which the API adds from
 * Better Auth's own `user`/`session` statements.
 */
export const rolePermissions: Record<string, Record<string, string[]>> = {
  [PermissionRoles.EventPoster]: merge(eventPosterPermissions),
  [PermissionRoles.EventApprover]: merge(eventApproverPermissions),
  [PermissionRoles.EventManager]: merge(eventManagerPermissions),
  [PermissionRoles.NoPermissions]: merge(),
  USER: merge(eventPosterPermissions),
  ORGANIZER: merge(eventPosterPermissions),
  MODERATOR: merge(eventPosterPermissions, eventApproverPermissions),
  SUPPORT: merge(eventPosterPermissions),
  ADMIN: merge(
    eventPosterPermissions,
    eventApproverPermissions,
    eventManagerPermissions,
    { crawler: ['manage'] }
  ),
};
