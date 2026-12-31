import { Router } from 'express';
import { requireSession } from '../middleware/session.js';
import { UsersController } from '../controllers/users.controller.js';

const router = Router();
const usersController = new UsersController();

router.get(
  '/me/subscriptions',
  requireSession,
  usersController.getSubscriptions
);
router.post(
  '/me/subscriptions',
  requireSession,
  usersController.addSubscription
);
router.delete(
  '/me/subscriptions/:categoryId',
  requireSession,
  usersController.removeSubscription
);
router.get(
  '/me/notification-settings',
  requireSession,
  usersController.getNotificationSettings
);
router.put(
  '/me/notification-settings',
  requireSession,
  usersController.updateNotificationSettings
);
router.get('/unsubscribe', usersController.unsubscribeGeneric);

export default router;
