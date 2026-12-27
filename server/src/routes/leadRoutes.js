import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import {
  listLeads,
  getTodaysWork,
  getLeadDetail,
  createLead,
  updateLead,
  bulkActionLeads,
  addActivity,
  uploadLeadFile,
  downloadLeadFile,
  listSavedViews,
  createSavedView,
  deleteSavedView
} from '../controllers/leadController.js';
import { authenticate } from '../middlewares/auth.js';

const uploadDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadDir),
  filename: (_, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`)
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });

const router = express.Router();

router.get('/', authenticate, listLeads);
router.get('/todays-work', authenticate, getTodaysWork);
router.get('/views', authenticate, listSavedViews);
router.post('/views', authenticate, createSavedView);
router.delete('/views/:viewId', authenticate, deleteSavedView);

router.post('/', authenticate, createLead);
router.post('/bulk', authenticate, bulkActionLeads);
router.get('/files/:fileId', authenticate, downloadLeadFile);

router.get('/:id', authenticate, getLeadDetail);
router.patch('/:id', authenticate, updateLead);
router.post('/:id/activities', authenticate, addActivity);
router.post('/:id/files', authenticate, upload.single('file'), uploadLeadFile);

export default router;
