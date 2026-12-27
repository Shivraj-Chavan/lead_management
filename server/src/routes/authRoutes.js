import express from 'express';
import {
  register,
  login,
  googleAuth,
  getMe,
  forgotPassword,
  resetPassword,
  listTeamUsers,
  createTeamUser,
  updateTeamUser
} from '../controllers/authController.js';
import { authenticate, requireAdmin } from '../middlewares/auth.js';

const router = express.Router();

router.post('/register', register);
router.post('/login', login);
router.post('/google', googleAuth);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);

router.get('/me', authenticate, getMe);
router.get('/users', authenticate, listTeamUsers);
router.post('/users', authenticate, requireAdmin, createTeamUser);
router.patch('/users/:userId', authenticate, requireAdmin, updateTeamUser);

export default router;
