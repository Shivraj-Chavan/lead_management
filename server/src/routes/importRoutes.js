import express from 'express';
import { previewImport, executeImport, listImports, undoImport } from '../controllers/importController.js';
import { authenticate, requireAdmin } from '../middlewares/auth.js';

const router = express.Router();

router.post('/preview', authenticate, previewImport);
router.post('/execute', authenticate, executeImport);
router.get('/history', authenticate, listImports);
router.post('/:importId/undo', authenticate, requireAdmin, undoImport);

export default router;
