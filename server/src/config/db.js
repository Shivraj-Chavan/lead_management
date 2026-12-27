import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

let pool = null;

export const initDbPool = () => {
  try {
    pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '3306', 10),
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'biz360_leads_db',
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      multipleStatements: true
    });
    console.log('[MySQL] Lead Management DB pool initialized.');
    return pool;
  } catch (err) {
    console.error('[MySQL] Pool creation failed:', err.message);
    return null;
  }
};

export const query = async (sql, params = []) => {
  if (!pool) {
    pool = initDbPool();
  }
  try {
    const [rows] = await pool.query(sql, params);
    return rows;
  } catch (err) {
    console.warn(`[MySQL Error] Query failed: ${err.message}`);
    throw err;
  }
};

export default { query, initDbPool };
