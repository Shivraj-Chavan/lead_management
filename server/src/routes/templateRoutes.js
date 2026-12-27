import express from 'express';
import { listTemplates, createTemplate, updateTemplate, deleteTemplate } from '../controllers/templateController.js';
import { authenticate, requireAdmin } from '../middlewares/auth.js';

const router = express.Router();

router.get('/', authenticate, listTemplates);
router.post('/', authenticate, requireAdmin, createTemplate);
router.patch('/:id', authenticate, requireAdmin, updateTemplate);
router.delete('/:id', authenticate, requireAdmin, deleteTemplate);

export default router;
