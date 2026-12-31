import { Router } from 'express';
import { AdminController } from '../controllers/admin.controller.js';
import { requireSession, requirePermission } from '../middleware/session.js';
import { EventActions } from '@whats-up-addis/shared';

const router = Router();
const adminController = new AdminController();

// Everything below needs a session; each group adds its own permission.
router.use(requireSession);

// Crawler administration: ADMIN only (crawler:manage)
router.use('/crawler', requirePermission('crawler', 'manage'));
router.get('/crawler/sources', adminController.getCrawlerSources);
router.get('/crawler/sources/:id', adminController.getCrawlerSourceById);
router.post('/crawler/sources', adminController.createCrawlerSource);
router.put('/crawler/sources/:id', adminController.updateCrawlerSource);
router.delete('/crawler/sources/:id', adminController.deleteCrawlerSource);
router.post('/crawler/run', adminController.triggerCrawl);

// Event management routes
router.get(
  '/events',
  requirePermission('event', [EventActions.Approve, EventActions.Manage]),
  adminController.getEvents
);
// Permission depends on the target status, so it is checked in the controller.
router.patch('/events/:id/status', adminController.updateEventStatus);

export default router;
