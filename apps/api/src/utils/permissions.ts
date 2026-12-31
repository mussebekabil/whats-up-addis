import { auth } from '../auth.js';
import { AppError } from '../middleware/error-handler.js';

/**
 * True when the user holds the permission through any of their roles.
 * Reads the user's role from the database on every call (no caching), so a
 * permission removed by an admin applies on the very next request.
 */
export const userHasPermission = async (
  userId: string,
  resource: string,
  action: string
): Promise<boolean> => {
  const result = await auth.api.userHasPermission({
    body: { userId, permissions: { [resource]: [action] } },
  });
  return result.success;
};

/** True when the user holds at least one of the actions on the resource. */
export const userHasAnyPermission = async (
  userId: string,
  resource: string,
  actions: readonly string[]
): Promise<boolean> => {
  for (const action of actions) {
    if (await userHasPermission(userId, resource, action)) return true;
  }
  return false;
};

export const missingPermissionError = (
  resource: string,
  actions: readonly string[]
) =>
  new AppError(
    403,
    `You do not have permission to do this. Missing permission: ${actions
      .map((a) => `${resource}:${a}`)
      .join(' or ')}`
  );

/** Throws a 403 AppError unless the user holds any of the actions. */
export const assertPermission = async (
  userId: string,
  resource: string,
  actions: readonly string[]
): Promise<void> => {
  if (!(await userHasAnyPermission(userId, resource, actions))) {
    throw missingPermissionError(resource, actions);
  }
};
