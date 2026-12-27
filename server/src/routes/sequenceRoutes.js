import express from 'express';
import {
  listSequences,
  createSequence,
  deleteSequence,
  enrollLeadsInSequence,
  stopEnrollment,
  sendDirectEmail,
  triggerSequenceRunner
} from '../controllers/sequenceController.js';
import { authenticate, requireAdmin } from '../middlewares/auth.js';

const router = express.Router();

router.get('/', authenticate, listSequences);
router.post('/', authenticate, requireAdmin, createSequence);
router.delete('/:id', authenticate, requireAdmin, deleteSequence);
router.post('/:id/enroll', authenticate, enrollLeadsInSequence);
router.post('/enrollments/:enrollmentId/stop', authenticate, stopEnrollment);
router.post('/send-email', authenticate, sendDirectEmail);
router.post('/run-due', authenticate, requireAdmin, triggerSequenceRunner);

export default router;
