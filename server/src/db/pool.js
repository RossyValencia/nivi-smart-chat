import pg from 'pg';

let pool;

export function getPool() {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('Falta DATABASE_URL en server/.env');
    pool = new pg.Pool({ connectionString: url, max: 10 });
  }
  return pool;
}

export const query = (text, params) => getPool().query(text, params);

export async function closePool() {
  if (pool) await pool.end();
  pool = undefined;
}
