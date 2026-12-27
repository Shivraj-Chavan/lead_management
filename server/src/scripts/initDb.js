import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function ensureDatabaseAndSchema() {
  const dbName = process.env.DB_NAME || 'biz360_leads_db';
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true
  });

  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
    await conn.query(`USE \`${dbName}\`;`);

    const schemaPath = path.resolve(__dirname, '../db/schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    await conn.query(schemaSql);
    console.log(`[LeadDB] Database '${dbName}' and all tables verified/created successfully.`);
  } finally {
    await conn.end();
  }
}

// Run directly when executed via `npm run db:init`
if (process.argv[1] && process.argv[1].endsWith('initDb.js')) {
  ensureDatabaseAndSchema()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[LeadDB] Init failed:', err);
      process.exit(1);
    });
}
