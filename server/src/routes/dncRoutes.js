import express from 'express';
import { listDnc, addToDnc, removeFromDnc } from '../controllers/dncController.js';
import { authenticate, requireAdmin } from '../middlewares/auth.js';

const router = express.Router();

router.get('/', authenticate, listDnc);
router.post('/', authenticate, addToDnc);
router.delete('/:id', authenticate, requireAdmin, removeFromDnc);

export default router;
