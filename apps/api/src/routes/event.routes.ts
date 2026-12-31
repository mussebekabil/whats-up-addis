import { Router } from 'express';
import { EventController } from '../controllers/event.controller.js';
import { requireSession, requirePermission } from '../middleware/session.js';
import { EventActions } from '@whats-up-addis/shared';
import { apiLimiter } from '../middleware/rate-limit.js';

const router = Router();
const eventController = new EventController();

router.get('/', apiLimiter, eventController.getEvents);
router.get('/search', apiLimiter, eventController.searchEvents);
router.get('/:id', apiLimiter, eventController.getEventById);
router.post(
  '/',
  requireSession,
  requirePermission('event', EventActions.Create),
  eventController.createEvent
);
// Ownership vs. manage is decided in the service (needs the event's owner).
router.put('/:id', requireSession, eventController.updateEvent);
router.delete('/:id', requireSession, eventController.deleteEvent);

export default router;
