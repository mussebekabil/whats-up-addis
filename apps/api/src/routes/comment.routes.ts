import { Router } from 'express';
import { CommentController } from '../controllers/comment.controller.js';
import { requireSession, optionalSession } from '../middleware/session.js';

const router = Router();
const commentController = new CommentController();

// Get comments for an event (public, but shows like status if authenticated)
router.get(
  '/events/:eventId/comments',
  optionalSession,
  commentController.getComments
);

// Create a comment (requires auth)
router.post(
  '/events/:eventId/comments',
  requireSession,
  commentController.createComment
);

// Update a comment (requires auth)
router.put(
  '/comments/:commentId',
  requireSession,
  commentController.updateComment
);

// Delete a comment (requires auth)
router.delete(
  '/comments/:commentId',
  requireSession,
  commentController.deleteComment
);

// Toggle like on a comment (requires auth)
router.post(
  '/comments/:commentId/like',
  requireSession,
  commentController.toggleLike
);

export default router;
