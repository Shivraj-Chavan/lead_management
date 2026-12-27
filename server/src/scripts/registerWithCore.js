import crypto from 'crypto';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Registers "Lead Management" (slug: 'leads') in the Biz360 Core Platform database
 * so it appears in the Core Dashboard, App Switcher, and Subscriptions catalog.
 */
async function registerLeadProductInCore() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '69.62.84.113',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'vwt2025',
    database: 'biz360_platform'
  });

  try {
    const [existing] = await conn.query("SELECT id FROM products WHERE slug = 'leads' LIMIT 1");
    let prodId;

    if (existing.length > 0) {
      prodId = existing[0].id;
      await conn.query(
        `UPDATE products
         SET name = 'Lead Management',
             description = 'Import Bing Maps / MapsLeads CSVs, clean duplicates, run email sequences, and follow up via Phone & WhatsApp.',
             icon = 'Target',
             app_url = 'http://localhost:5004',
             status = 'active',
             is_visible = 1,
             is_trial_enabled = 1,
             trial_duration_days = 14,
             updated_at = UTC_TIMESTAMP()
         WHERE id = ?`,
        [prodId]
      );
      console.log(`[CoreRegister] Updated existing 'leads' product (${prodId}) in biz360_platform.`);
    } else {
      prodId = crypto.randomUUID();
      await conn.query(
        `INSERT INTO products (
           id, name, slug, description, icon, app_url, status, display_order,
           is_visible, is_trial_enabled, trial_duration_days, created_at, updated_at
         ) VALUES (?, 'Lead Management', 'leads',
           'Import Bing Maps / MapsLeads CSVs, clean duplicates, run email sequences, and follow up via Phone & WhatsApp.',
           'Target', 'http://localhost:5004', 'active', 2, 1, 1, 14, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
        [prodId]
      );

      const features = [
        { key: 'leads.import', name: 'Excel/CSV MapsLeads Import & Cleaning' },
        { key: 'leads.pipeline', name: '8-Stage Kanban & Table Pipeline' },
        { key: 'leads.sequences', name: 'SMTP Email Sequences & Auto-Stop' },
        { key: 'leads.whatsapp', name: 'Opt-In Compliant WhatsApp & DNC List' }
      ];
      for (const f of features) {
        await conn.query(
          `INSERT INTO product_features (id, product_id, feature_key, name, created_at, updated_at)
           VALUES (?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
          [crypto.randomUUID(), prodId, f.key, f.name]
        );
      }

      const plans = [
        { name: 'Starter', price: 29.0 },
        { name: 'Growth', price: 79.0 }
      ];
      for (const p of plans) {
        await conn.query(
          `INSERT INTO plans (id, product_id, name, description, price, currency, billing_interval, trial_days, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'USD', 'monthly', 14, 'active', UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
          [crypto.randomUUID(), prodId, p.name, `${p.name} plan for Lead Management`, p.price]
        );
      }
      console.log(`[CoreRegister] Registered new 'leads' product (${prodId}) with features & plans in biz360_platform.`);
    }
  } finally {
    await conn.end();
  }
}

registerLeadProductInCore()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[CoreRegister] Error:', err.message);
    process.exit(1);
  });
