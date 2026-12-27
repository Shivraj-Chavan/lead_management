import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { forwardCoreGoogleAuth, forwardCoreEmailLogin, shadowCoreTenant } from '../services/corePlatformService.js';
import { sendRawEmail } from '../services/emailService.js';

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_unified_saas_jwt_key_2026_!#@$';
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5176';

const signToken = (payload) => jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });

export const register = async (req, res) => {
  try {
    const { name, email, password, businessName } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'Name, email, and password are required' });
    }
    const cleanEmail = email.toLowerCase().trim();
    const existing = await query('SELECT id FROM sys_users WHERE LOWER(email) = ?', [cleanEmail]);
    if (existing?.length > 0) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists' });
    }

    const userId = crypto.randomUUID();
    const passwordHash = await bcrypt.hash(password, 10);
    const avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=4f46e5&color=fff`;

    await query(
      `INSERT INTO sys_users (id, email, name, avatar, password_hash, global_role, status)
       VALUES (?, ?, ?, ?, ?, 'USER', 'ACTIVE')`,
      [userId, cleanEmail, name.trim(), avatar, passwordHash]
    );

    // Create default business workspace for this new Admin
    const bizId = crypto.randomUUID();
    const bName = (businessName || `${name.trim()}'s Sales Team`).trim();
    const slug = bName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') + '-' + bizId.slice(0, 6);

    await query(
      `INSERT INTO sys_businesses (id, owner_id, name, slug, status) VALUES (?, ?, ?, ?, 'ACTIVE')`,
      [bizId, userId, bName, slug]
    );

    await query(
      `INSERT INTO sys_business_members (id, business_id, user_id, role, status) VALUES (?, ?, ?, 'ADMIN', 'ACTIVE')`,
      [crypto.randomUUID(), bizId, userId]
    );

    const token = signToken({ userId, id: userId, email: cleanEmail, name: name.trim(), role: 'ADMIN', businessId: bizId });

    return res.status(201).json({
      success: true,
      token,
      user: { id: userId, email: cleanEmail, name: name.trim(), avatar, role: 'ADMIN', isAdmin: true, businessId: bizId },
      business: { id: bizId, name: bName, slug }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required' });
    }
    const cleanEmail = email.toLowerCase().trim();

    // 1. Check local sys_users with password_hash first
    const users = await query('SELECT * FROM sys_users WHERE LOWER(email) = ? LIMIT 1', [cleanEmail]);
    const localUser = users?.[0];

    if (localUser && localUser.password_hash) {
      if (localUser.status === 'INACTIVE') {
        return res.status(403).json({ success: false, message: 'Your account has been deactivated by an Admin.' });
      }
      const valid = await bcrypt.compare(password, localUser.password_hash);
      if (!valid) {
        return res.status(401).json({ success: false, message: 'Invalid email or password' });
      }

      const bizRows = await query(
        `SELECT b.*, COALESCE(m.role, IF(b.owner_id = ?, 'ADMIN', 'SALES')) as member_role
         FROM sys_businesses b
         LEFT JOIN sys_business_members m ON b.id = m.business_id AND m.user_id = ?
         WHERE (b.owner_id = ? OR (m.user_id = ? AND m.status = 'ACTIVE')) AND b.status = 'ACTIVE'
         ORDER BY b.created_at ASC`,
        [localUser.id, localUser.id, localUser.id, localUser.id]
      );
      const activeBiz = bizRows?.[0] || null;
      const role = activeBiz?.member_role === 'ADMIN' || localUser.global_role === 'SUPER_ADMIN' ? 'ADMIN' : 'SALES';

      const token = signToken({
        userId: localUser.id,
        id: localUser.id,
        email: localUser.email,
        name: localUser.name,
        role,
        businessId: activeBiz?.id || null
      });

      return res.json({
        success: true,
        token,
        user: {
          id: localUser.id,
          email: localUser.email,
          name: localUser.name,
          avatar: localUser.avatar,
          role,
          isAdmin: role === 'ADMIN',
          businessId: activeBiz?.id || null
        },
        business: activeBiz,
        businesses: bizRows || []
      });
    }

    // 2. Fallback: Try Biz360 Core Platform email/password login
    try {
      const coreRes = await forwardCoreEmailLogin(cleanEmail, password);
      if (coreRes?.success && coreRes.data) {
        const { user, businesses } = coreRes.data;
        const accessToken = coreRes.data.accessToken || coreRes.data.tokens?.accessToken;
        const activeBiz = businesses?.[0] || null;
        await shadowCoreTenant({ user, activeBusiness: activeBiz });

        const isAdmin = Boolean(activeBiz?.isOwner || user.isSuperAdmin || (activeBiz?.role || '').toUpperCase().includes('ADMIN'));
        return res.json({
          success: true,
          token: accessToken,
          user: {
            id: user.id,
            email: user.email,
            name: user.displayName || user.fullName || user.email.split('@')[0],
            avatar: user.profileImage || user.avatarUrl,
            role: isAdmin ? 'ADMIN' : 'SALES',
            isAdmin,
            businessId: activeBiz?.id || null
          },
          business: activeBiz,
          businesses: businesses || []
        });
      }
    } catch (e) {}

    return res.status(401).json({ success: false, message: 'Invalid email or password' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const googleAuth = async (req, res) => {
  try {
    const { credential } = req.body;
    if (!credential) {
      return res.status(400).json({ success: false, message: 'Google credential is required' });
    }

    const coreRes = await forwardCoreGoogleAuth({ idToken: credential });
    if (coreRes?.success && coreRes.data) {
      const { user, businesses } = coreRes.data;
      const accessToken = coreRes.data.accessToken || coreRes.data.tokens?.accessToken;
      const activeBiz = businesses?.[0] || null;
      await shadowCoreTenant({ user, activeBusiness: activeBiz });

      const isAdmin = Boolean(activeBiz?.isOwner || user.isSuperAdmin || (activeBiz?.role || '').toUpperCase().includes('ADMIN'));
      return res.json({
        success: true,
        token: accessToken,
        user: {
          id: user.id,
          email: user.email,
          name: user.displayName || user.fullName || user.email.split('@')[0],
          avatar: user.profileImage || user.avatarUrl,
          role: isAdmin ? 'ADMIN' : 'SALES',
          isAdmin,
          businessId: activeBiz?.id || null
        },
        business: activeBiz,
        businesses: businesses || []
      });
    }

    return res.status(401).json({ success: false, message: coreRes?.message || 'Google login failed' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getMe = async (req, res) => {
  try {
    const userId = req.user.id;
    const bizRows = await query(
      `SELECT DISTINCT b.*, COALESCE(m.role, IF(b.owner_id = ?, 'ADMIN', 'SALES')) as member_role
       FROM sys_businesses b
       LEFT JOIN sys_business_members m ON b.id = m.business_id AND m.user_id = ?
       WHERE (b.owner_id = ? OR (m.user_id = ? AND m.status = 'ACTIVE')) AND b.status = 'ACTIVE'
       ORDER BY b.created_at ASC`,
      [userId, userId, userId, userId]
    );

    const activeBusiness =
      bizRows.find((b) => b.id === req.businessId) ||
      req.business ||
      bizRows[0] ||
      null;

    // Fetch active Core products if available for App Switcher
    const activeApps = req.coreContext?.products?.filter(
      (p) => p.enabledForBusiness && p.userHasAccess
    ) || [];

    return res.json({
      success: true,
      user: {
        ...req.user,
        businessId: activeBusiness?.id || req.businessId || null
      },
      business: activeBusiness,
      businesses: bizRows || [],
      activeApps
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email address is required' });
    }
    const cleanEmail = email.toLowerCase().trim();
    const users = await query('SELECT id, name, email FROM sys_users WHERE LOWER(email) = ? LIMIT 1', [cleanEmail]);

    if (!users || users.length === 0) {
      // Security: return generic success
      return res.json({ success: true, message: 'If an account exists for that email, a reset link has been generated.' });
    }

    const user = users[0];
    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');

    await query(
      `INSERT INTO password_resets (id, user_id, email, token, expires_at) VALUES (?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), user.id, cleanEmail, token, expiresAt]
    );

    const resetLink = `${CLIENT_URL}/#reset-password?token=${token}`;

    // Try sending via business SMTP if configured, otherwise return devResetLink for easy self-service testing
    let emailDispatched = false;
    try {
      const mem = await query('SELECT business_id FROM sys_business_members WHERE user_id = ? LIMIT 1', [user.id]);
      if (mem?.[0]?.business_id) {
        const sent = await sendRawEmail(mem[0].business_id, {
          to: cleanEmail,
          subject: 'Reset your Biz360 LeadFlow password',
          html: `<p>Hi ${user.name},</p><p>Click the link below to reset your password (valid for 1 hour):</p><p><a href="${resetLink}">${resetLink}</a></p>`
        });
        emailDispatched = Boolean(sent?.sent);
      }
    } catch (e) {}

    return res.json({
      success: true,
      message: emailDispatched
        ? 'Password reset link sent to your email.'
        : 'Password reset link generated (configure SMTP in Settings to email automatically).',
      resetLink: !emailDispatched ? resetLink : undefined,
      resetToken: !emailDispatched ? token : undefined
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword || newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'Valid reset token and password (min 6 chars) are required' });
    }

    const rows = await query(
      `SELECT * FROM password_resets WHERE token = ? AND used_at IS NULL AND expires_at > NOW() LIMIT 1`,
      [token]
    );
    if (!rows || rows.length === 0) {
      return res.status(400).json({ success: false, message: 'Reset token is invalid or has expired' });
    }

    const pr = rows[0];
    const hash = await bcrypt.hash(newPassword, 10);
    await query('UPDATE sys_users SET password_hash = ? WHERE id = ?', [hash, pr.user_id]);
    await query('UPDATE password_resets SET used_at = NOW() WHERE id = ?', [pr.id]);

    return res.json({ success: true, message: 'Password has been reset successfully. You can now log in.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

// Admin Team / User Management
export const listTeamUsers = async (req, res) => {
  try {
    const bizId = req.businessId;
    if (!bizId) return res.json({ success: true, users: [] });

    const rows = await query(
      `SELECT u.id, u.name, u.email, u.avatar, u.phone, m.role, m.status, m.created_at as joinedAt,
              (SELECT COUNT(*) FROM leads l WHERE l.business_id = m.business_id AND l.assigned_to = u.id AND l.is_deleted = 0) as assignedLeadsCount
       FROM sys_business_members m
       JOIN sys_users u ON m.user_id = u.id
       WHERE m.business_id = ?
       ORDER BY m.role ASC, u.name ASC`,
      [bizId]
    );

    return res.json({ success: true, users: rows || [] });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const createTeamUser = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { name, email, password, role = 'SALES', phone = '' } = req.body;
    if (!name || !email) {
      return res.status(400).json({ success: false, message: 'Name and email are required' });
    }
    const cleanEmail = email.toLowerCase().trim();
    const assignedRole = role.toUpperCase() === 'ADMIN' ? 'ADMIN' : 'SALES';

    let userId;
    const existing = await query('SELECT id FROM sys_users WHERE LOWER(email) = ?', [cleanEmail]);
    if (existing?.length > 0) {
      userId = existing[0].id;
      if (password && password.length >= 6) {
        const hash = await bcrypt.hash(password, 10);
        await query('UPDATE sys_users SET password_hash = ?, name = ? WHERE id = ?', [hash, name.trim(), userId]);
      }
    } else {
      userId = crypto.randomUUID();
      const hash = await bcrypt.hash(password || 'Sales@123', 10);
      const avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=4f46e5&color=fff`;
      await query(
        `INSERT INTO sys_users (id, email, name, avatar, phone, password_hash, status)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`,
        [userId, cleanEmail, name.trim(), avatar, phone, hash]
      );
    }

    await query(
      `INSERT INTO sys_business_members (id, business_id, user_id, role, status)
       VALUES (?, ?, ?, ?, 'ACTIVE')
       ON DUPLICATE KEY UPDATE role = VALUES(role), status = 'ACTIVE'`,
      [crypto.randomUUID(), bizId, userId, assignedRole]
    );

    return res.status(201).json({
      success: true,
      user: { id: userId, name: name.trim(), email: cleanEmail, role: assignedRole, status: 'ACTIVE' }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const updateTeamUser = async (req, res) => {
  try {
    const bizId = req.businessId;
    const { userId } = req.params;
    const { role, status, name, password } = req.body;

    if (name) {
      await query('UPDATE sys_users SET name = ? WHERE id = ?', [name.trim(), userId]);
    }
    if (password && password.length >= 6) {
      const hash = await bcrypt.hash(password, 10);
      await query('UPDATE sys_users SET password_hash = ? WHERE id = ?', [hash, userId]);
    }
    if (role) {
      const assignedRole = role.toUpperCase() === 'ADMIN' ? 'ADMIN' : 'SALES';
      await query('UPDATE sys_business_members SET role = ? WHERE business_id = ? AND user_id = ?', [assignedRole, bizId, userId]);
    }
    if (status) {
      const st = status.toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await query('UPDATE sys_business_members SET status = ? WHERE business_id = ? AND user_id = ?', [st, bizId, userId]);
    }

    return res.json({ success: true, message: 'User updated successfully' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};
