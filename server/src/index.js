import { createApp } from './app.js';
import { migrate } from './db/migrate.js';
import { isConfigured } from './services/claude.js';

const port = Number(process.env.PORT || 3001);

try {
  await migrate();
} catch (e) {
  console.error('✘ No se pudo conectar/migrar PostgreSQL:', e.message);
  console.error('  ¿Está corriendo la base de datos? Ejecuta: npm run db:up');
  process.exit(1);
}

if (!isConfigured()) {
  console.warn('⚠ ANTHROPIC_API_KEY no está definida: la app abrirá, pero no podrá generar respuestas.');
}

// Solo escucha en localhost por defecto (la clave de API vive en este proceso).
const host = process.env.HOST || '127.0.0.1';
createApp().listen(port, host, () => console.log(`✔ Nivi API en http://${host}:${port}`));
