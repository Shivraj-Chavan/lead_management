import express from 'express';
import { getReports, getAnalyticsSummary } from '../controllers/reportController.js';
import { authenticate, requireAdmin } from '../middlewares/auth.js';

const router = express.Router();

router.get('/summary', getAnalyticsSummary);
router.get('/overview', authenticate, requireAdmin, getReports);

export default router;
