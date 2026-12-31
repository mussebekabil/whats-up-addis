import { Router } from 'express';
import { RatingController } from '../controllers/rating.controller.js';
import { requireSession, optionalSession } from '../middleware/session.js';

const router = Router();
const ratingController = new RatingController();

// Get rating stats for an event (public, but shows user rating if authenticated)
router.get(
  '/events/:eventId/ratings',
  optionalSession,
  ratingController.getRatingStats
);

// Create or update a rating (requires auth)
router.post(
  '/events/:eventId/ratings',
  requireSession,
  ratingController.createOrUpdateRating
);

// Delete a rating (requires auth)
router.delete(
  '/events/:eventId/ratings',
  requireSession,
  ratingController.deleteRating
);

export default router;
