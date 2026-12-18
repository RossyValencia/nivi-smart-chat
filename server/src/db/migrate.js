import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { getPool, closePool } from './pool.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export async function migrate() {
  const sql = readFileSync(path.join(here, 'schema.sql'), 'utf8');
  await getPool().query(sql);
}

// Ejecución directa: npm run migrate
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  migrate()
    .then(() => console.log('✔ Migración aplicada'))
    .catch((e) => {
      console.error('✘ Error en migración:', e.message);
      process.exitCode = 1;
    })
    .finally(closePool);
}
