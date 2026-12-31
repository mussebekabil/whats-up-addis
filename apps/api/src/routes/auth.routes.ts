import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller.js';
import { requireSession, requirePermission } from '../middleware/session.js';
import { authLimiter } from '../middleware/rate-limit.js';

const router = Router();
const authController = new AuthController();

router.post('/register', authLimiter, authController.register);
router.post('/login', authLimiter, authController.login);
router.post('/logout', authController.logout);
router.get('/me', requireSession, authController.getMe);
router.get(
  '/users',
  requireSession,
  requirePermission('user', 'list'),
  authController.getAllUsers
);

export default router;
