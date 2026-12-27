import express from 'express';
import { getSettings, updateSettings, recalculateAllScores, testSmtpConnection } from '../controllers/settingsController.js';
import { authenticate, requireAdmin } from '../middlewares/auth.js';

const router = express.Router();

router.get('/', authenticate, getSettings);
router.put('/', authenticate, requireAdmin, updateSettings);
router.post('/recalculate-scores', authenticate, requireAdmin, recalculateAllScores);
router.post('/test-smtp', authenticate, requireAdmin, testSmtpConnection);

export default router;
