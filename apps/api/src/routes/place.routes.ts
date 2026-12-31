import { Router } from 'express';
import { PlaceController } from '../controllers/place.controller.js';
import { apiLimiter } from '../middleware/rate-limit.js';
import { requireSession, optionalSession } from '../middleware/session.js';

const router = Router();
const placeController = new PlaceController();

router.get('/', apiLimiter, placeController.getPlaces);
router.get('/:id', apiLimiter, placeController.getPlaceById);
router.get('/:id/ratings', optionalSession, placeController.getRatingStats);
router.post(
  '/:id/ratings',
  requireSession,
  placeController.createOrUpdateRating
);
router.get('/:id/comments', optionalSession, placeController.getComments);
router.post('/:id/comments', requireSession, placeController.createComment);
router.post(
  '/:id/comments/:commentId/like',
  requireSession,
  placeController.toggleLike
);
router.delete(
  '/:id/comments/:commentId',
  requireSession,
  placeController.deleteComment
);

export default router;
