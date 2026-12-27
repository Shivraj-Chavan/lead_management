import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { query, initDbPool } from '../config/db.js';
import { ensureDatabaseAndSchema } from './initDb.js';

async function seedDev() {
  await ensureDatabaseAndSchema();
  initDbPool();

  const passwordHash = await bcrypt.hash('Password123!', 10);

  // 1. Admin User
  const adminEmail = 'admin@leadflow.test';
  const salesEmail = 'sales@leadflow.test';

  let adminId;
  const existingAdmin = await query('SELECT id FROM sys_users WHERE LOWER(email) = ?', [adminEmail]);
  if (existingAdmin.length > 0) {
    adminId = existingAdmin[0].id;
    await query('UPDATE sys_users SET password_hash = ?, status = "ACTIVE" WHERE id = ?', [passwordHash, adminId]);
  } else {
    adminId = crypto.randomUUID();
    await query(
      `INSERT INTO sys_users (id, email, name, avatar, password_hash, global_role, status)
       VALUES (?, ?, 'Alex Admin', 'https://ui-avatars.com/api/?name=Alex+Admin&background=4f46e5&color=fff', ?, 'USER', 'ACTIVE')`,
      [adminId, adminEmail, passwordHash]
    );
  }

  // 2. Sales User
  let salesId;
  const existingSales = await query('SELECT id FROM sys_users WHERE LOWER(email) = ?', [salesEmail]);
  if (existingSales.length > 0) {
    salesId = existingSales[0].id;
    await query('UPDATE sys_users SET password_hash = ?, status = "ACTIVE" WHERE id = ?', [passwordHash, salesId]);
  } else {
    salesId = crypto.randomUUID();
    await query(
      `INSERT INTO sys_users (id, email, name, avatar, password_hash, global_role, status)
       VALUES (?, ?, 'Sam Sales', 'https://ui-avatars.com/api/?name=Sam+Sales&background=10b981&color=fff', ?, 'USER', 'ACTIVE')`,
      [salesId, salesEmail, passwordHash]
    );
  }

  // 3. Dev Business
  const slug = 'biz360-sales-demo';
  let bizId;
  const existingBiz = await query('SELECT id FROM sys_businesses WHERE slug = ?', [slug]);
  if (existingBiz.length > 0) {
    bizId = existingBiz[0].id;
  } else {
    bizId = crypto.randomUUID();
    await query(
      `INSERT INTO sys_businesses (id, owner_id, name, slug, timezone, status)
       VALUES (?, ?, 'Biz360 Sales Demo Team', ?, 'Asia/Kolkata', 'ACTIVE')`,
      [bizId, adminId, slug]
    );
  }

  // Memberships
  await query(
    `INSERT INTO sys_business_members (id, business_id, user_id, role, status)
     VALUES (?, ?, ?, 'ADMIN', 'ACTIVE')
     ON DUPLICATE KEY UPDATE role = 'ADMIN', status = 'ACTIVE'`,
    [crypto.randomUUID(), bizId, adminId]
  );

  await query(
    `INSERT INTO sys_business_members (id, business_id, user_id, role, status)
     VALUES (?, ?, ?, 'SALES', 'ACTIVE')
     ON DUPLICATE KEY UPDATE role = 'SALES', status = 'ACTIVE'`,
    [crypto.randomUUID(), bizId, salesId]
  );

  console.log('[SeedDev] Dev credentials ready!');
  console.log('Admin:', adminEmail, '/ Password123!');
  console.log('Sales:', salesEmail, '/ Password123!');
  process.exit(0);
}

seedDev().catch((err) => {
  console.error('[SeedDev] Error:', err);
  process.exit(1);
});
