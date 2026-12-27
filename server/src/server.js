import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import morgan from 'morgan';
import { initDbPool } from './config/db.js';
import { ensureDatabaseAndSchema } from './scripts/initDb.js';

import authRoutes from './routes/authRoutes.js';
import leadRoutes from './routes/leadRoutes.js';
import importRoutes from './routes/importRoutes.js';
import dncRoutes from './routes/dncRoutes.js';
import templateRoutes from './routes/templateRoutes.js';
import sequenceRoutes from './routes/sequenceRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import { handlePublicUnsubscribe, processDueSequenceEmails } from './controllers/sequenceController.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5004;

// CORS configuration matching Biz360 Core & Attendance
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const isAllowed =
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
      /^http:\/\/69\.62\.84\.113(:\d+)?$/.test(origin) ||
      /^https?:\/\/([a-z0-9-]+\.)*vortexwebtechnologies\.com(:\d+)?$/i.test(origin) ||
      process.env.NODE_ENV !== 'production';
    return callback(null, isAllowed);
  },
  credentials: true
}));

app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

// Health Check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'OK',
    service: 'Biz360 Lead Management Backend',
    timestamp: new Date().toISOString()
  });
});

// Public Unsubscribe Link Endpoint (for sequence emails)
app.get('/api/v1/public/unsubscribe/:token', handlePublicUnsubscribe);

// Authenticated API Modules
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/leads', leadRoutes);
app.use('/api/v1/imports', importRoutes);
app.use('/api/v1/dnc', dncRoutes);
app.use('/api/v1/templates', templateRoutes);
app.use('/api/v1/sequences', sequenceRoutes);
app.use('/api/v1/settings', settingsRoutes);
app.use('/api/v1/reports', reportRoutes);
app.use('/api/v1/analytics', reportRoutes);

// Serve built client dist in production
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDistPath = path.resolve(__dirname, '../../client/dist');

if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    const indexPath = path.join(clientDistPath, 'index.html');
    if (fs.existsSync(indexPath)) return res.sendFile(indexPath);
    next();
  });
}

app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
});

app.use((err, req, res, next) => {
  console.error('[LeadServer Error]', err);
  res.status(err.status || 500).json({ success: false, message: err.message || 'Internal Server Error' });
});

// Start server + auto-ensure DB schema + background sequence processor (every 5 min)
async function start() {
  try {
    await ensureDatabaseAndSchema();
  } catch (err) {
    console.warn('[LeadServer] Auto-schema notice:', err.message);
  }

  initDbPool();

  app.listen(PORT, () => {
    console.log(`🚀 Biz360 Lead Management Server running on http://localhost:${PORT}`);
  });

  // Periodic sequence runner (checks every 5 minutes)
  setInterval(() => {
    processDueSequenceEmails().catch((e) => console.warn('[SequenceRunner] Tick error:', e.message));
  }, 5 * 60 * 1000);
}

start();
