import { Response, NextFunction } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { auth } from '../auth.js';
import { AppError } from './error-handler.js';
import type { AuthRequest } from './auth.js';
import { assertPermission } from '../utils/permissions.js';

const loadSession = async (req: AuthRequest) => {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(req.headers),
  });
  if (!session) return null;
  req.user = {
    id: session.user.id,
    email: session.user.email,
    role: session.user.role ?? 'USER',
  };
  return session;
};

/** 401 unless a valid Better Auth session (Bearer token) is present. */
export const requireSession = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  try {
    const session = await loadSession(req);
    if (!session) throw new AppError(401, 'You need to sign in to do this');
    next();
  } catch (error) {
    next(error);
  }
};

/** Attaches `req.user` when a valid session exists; never rejects. */
export const optionalSession = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  try {
    await loadSession(req);
  } catch (error) {
    console.log('Optional session lookup failed:', error);
  }
  next();
};

/**
 * 403 unless the signed-in user holds at least one of the actions on the
 * resource (checked against live DB state). Use after `requireSession`.
 */
export const requirePermission =
  (resource: string, actions: string | readonly string[]) =>
  async (req: AuthRequest, _res: Response, next: NextFunction) => {
    try {
      if (!req.user) throw new AppError(401, 'You need to sign in to do this');
      await assertPermission(
        req.user.id,
        resource,
        typeof actions === 'string' ? [actions] : actions
      );
      next();
    } catch (error) {
      next(error);
    }
  };
