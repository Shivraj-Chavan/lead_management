import crypto from 'crypto';
import { query } from '../config/db.js';

const BIZ360_CORE_URL = process.env.BIZ360_CORE_URL || 'http://localhost:5001';

// 15s cache to avoid flooding Core API
const contextCache = new Map();

export async function validateCoreContext(token, businessId = null) {
  if (!token) return null;
  const cacheKey = `${token}_${businessId || ''}`;
  const cached = contextCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.context;
  }

  try {
    const headers = { Authorization: `Bearer ${token}` };
    if (businessId) headers['X-Business-Id'] = businessId;

    const response = await fetch(`${BIZ360_CORE_URL}/api/v1/context`, {
      method: 'GET',
      headers
    });
    if (!response.ok) return null;

    const result = await response.json();
    if (!result.success || !result.data) return null;

    contextCache.set(cacheKey, {
      context: result.data,
      expiresAt: Date.now() + 15000
    });
    return result.data;
  } catch (err) {
    console.warn('[CorePlatformService] Context check skipped:', err.message);
    return null;
  }
}

export function mapCoreRoleToLeadRole(coreContext) {
  if (!coreContext) return 'SALES';
  const user = coreContext.user || {};
  const activeBusiness = coreContext.business || coreContext.activeBusiness;
  const membership = coreContext.membership;

  if (user.isSuperAdmin) return 'ADMIN';

  const isOwner = Boolean(
    activeBusiness?.isOwner ||
    activeBusiness?.ownerUserId === user.id ||
    activeBusiness?.owner_id === user.id
  );
  if (isOwner) return 'ADMIN';

  const roles = [];
  if (membership?.role) {
    roles.push(typeof membership.role === 'string' ? membership.role : (membership.role.slug || membership.role.name || ''));
  }
  if (Array.isArray(coreContext.roles)) {
    coreContext.roles.forEach((r) => roles.push(typeof r === 'string' ? r : (r.slug || r.name || '')));
  }
  const combined = roles.join(' ').toUpperCase();
  if (combined.includes('OWNER') || combined.includes('ADMIN') || combined.includes('MANAGER')) {
    return 'ADMIN';
  }
  return 'SALES';
}

export async function shadowCoreTenant(context) {
  if (!context || !context.user) return;
  const user = context.user;
  const activeBusiness = context.business || context.activeBusiness;
  const userName =
    user.displayName ||
    user.fullName ||
    `${user.firstName || ''} ${user.lastName || ''}`.trim() ||
    user.email.split('@')[0];
  const avatar =
    user.profileImage ||
    user.avatarUrl ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(userName)}&background=4f46e5&color=fff`;

  try {
    await query(
      `INSERT INTO sys_users (id, email, name, avatar, global_role, status)
       VALUES (?, ?, ?, ?, ?, 'ACTIVE')
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         email = VALUES(email),
         avatar = VALUES(avatar),
         status = 'ACTIVE'`,
      [user.id, user.email.toLowerCase().trim(), userName, avatar, user.isSuperAdmin ? 'SUPER_ADMIN' : 'USER']
    );

    if (activeBusiness && activeBusiness.id) {
      const realOwnerId =
        activeBusiness.ownerUserId ||
        activeBusiness.owner_user_id ||
        activeBusiness.ownerId ||
        user.id;

      await query(
        `INSERT INTO sys_businesses (id, owner_id, name, slug, timezone, status)
         VALUES (?, ?, ?, ?, ?, 'ACTIVE')
         ON DUPLICATE KEY UPDATE
           name = VALUES(name),
           status = 'ACTIVE',
           owner_id = COALESCE(sys_businesses.owner_id, VALUES(owner_id))`,
        [
          activeBusiness.id,
          realOwnerId,
          activeBusiness.name,
          activeBusiness.slug || activeBusiness.id,
          activeBusiness.timezone || 'Asia/Kolkata'
        ]
      );

      const mappedRole = mapCoreRoleToLeadRole(context);
      await query(
        `INSERT INTO sys_business_members (id, business_id, user_id, role, status)
         VALUES (?, ?, ?, ?, 'ACTIVE')
         ON DUPLICATE KEY UPDATE role = VALUES(role), status = 'ACTIVE'`,
        [crypto.randomUUID(), activeBusiness.id, user.id, mappedRole]
      );
    }
  } catch (err) {
    console.warn('[CorePlatformService] Shadow tenant note:', err.message);
  }
}

export async function forwardCoreGoogleAuth(payload) {
  const response = await fetch(`${BIZ360_CORE_URL}/api/v1/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return response.json();
}

export async function forwardCoreEmailLogin(email, password) {
  const response = await fetch(`${BIZ360_CORE_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  return response.json();
}
