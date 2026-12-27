import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { validateCoreContext, shadowCoreTenant, mapCoreRoleToLeadRole } from '../services/corePlatformService.js';

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_unified_saas_jwt_key_2026_!#@$';
const CORE_JWT_SECRET = process.env.CORE_JWT_SECRET || 'dev_jwt_access_secret_super_secure_32_chars_long';

export const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.split(' ')[1]
        : (req.query.token || null);

    if (!token) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const incomingBusinessId = req.headers['x-business-id'] || req.query.businessId || null;
    req.token = token;

    // 1. Validate against Biz360 Core Platform first (unified SSO)
    try {
      const coreContext = await validateCoreContext(token, incomingBusinessId);
      if (coreContext && coreContext.user) {
        await shadowCoreTenant(coreContext);
        const mappedRole = mapCoreRoleToLeadRole(coreContext);
        const activeBiz = coreContext.business || coreContext.activeBusiness || null;

        req.user = {
          id: coreContext.user.id,
          userId: coreContext.user.id,
          email: coreContext.user.email,
          name:
            coreContext.user.displayName ||
            coreContext.user.fullName ||
            coreContext.user.email.split('@')[0],
          avatar: coreContext.user.profileImage || coreContext.user.avatarUrl || null,
          role: mappedRole,
          isAdmin: mappedRole === 'ADMIN',
          isSuperAdmin: Boolean(coreContext.user.isSuperAdmin)
        };
        req.business = activeBiz;
        req.businessId = activeBiz?.id || incomingBusinessId || null;
        req.coreContext = coreContext;
        return next();
      }
    } catch (e) {
      // Fallback to local JWT verification
    }

    // 2. Local JWT verification (supports both local LeadFlow JWT and Core JWT secret)
    let decoded = null;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch (e1) {
      try {
        decoded = jwt.verify(token, CORE_JWT_SECRET);
      } catch (e2) {}
    }

    if (!decoded) {
      return res.status(401).json({ success: false, message: 'Invalid or expired token' });
    }

    const userId = decoded.sub || decoded.userId || decoded.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Invalid token payload' });
    }

    const userRows = await query('SELECT id, email, name, avatar, global_role, status FROM sys_users WHERE id = ?', [userId]);
    const dbUser = userRows?.[0] || null;
    if (dbUser && dbUser.status === 'INACTIVE') {
      return res.status(403).json({ success: false, message: 'Account is deactivated' });
    }

    // Resolve business & membership role
    let resolvedBizId = incomingBusinessId || decoded.businessId || null;
    let role = (decoded.role || 'SALES').toUpperCase();

    if (resolvedBizId) {
      const memRows = await query(
        'SELECT role, status FROM sys_business_members WHERE business_id = ? AND user_id = ? LIMIT 1',
        [resolvedBizId, userId]
      );
      if (memRows?.[0]) {
        role = memRows[0].role.toUpperCase();
      } else {
        const owned = await query('SELECT id FROM sys_businesses WHERE id = ? AND owner_id = ?', [resolvedBizId, userId]);
        if (owned?.length > 0) role = 'ADMIN';
      }
    } else {
      const owned = await query('SELECT id FROM sys_businesses WHERE owner_id = ? AND status = "ACTIVE" LIMIT 1', [userId]);
      if (owned?.length > 0) {
        resolvedBizId = owned[0].id;
        role = 'ADMIN';
      } else {
        const mem = await query('SELECT business_id, role FROM sys_business_members WHERE user_id = ? AND status = "ACTIVE" LIMIT 1', [userId]);
        if (mem?.length > 0) {
          resolvedBizId = mem[0].business_id;
          role = mem[0].role.toUpperCase();
        }
      }
    }

    const isAdmin = role === 'ADMIN' || role === 'OWNER' || dbUser?.global_role === 'SUPER_ADMIN';
    req.user = {
      id: userId,
      userId,
      email: dbUser?.email || decoded.email,
      name: dbUser?.name || decoded.name || (decoded.email ? decoded.email.split('@')[0] : 'User'),
      avatar: dbUser?.avatar || null,
      role: isAdmin ? 'ADMIN' : 'SALES',
      isAdmin,
      isSuperAdmin: dbUser?.global_role === 'SUPER_ADMIN'
    };
    req.businessId = resolvedBizId;
    return next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Authentication error', error: err.message });
  }
};

export const requireAdmin = (req, res, next) => {
  if (!req.user?.isAdmin) {
    return res.status(403).json({ success: false, message: 'Admin privileges required for this action' });
  }
  return next();
};
