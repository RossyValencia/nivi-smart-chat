import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApiRouter } from './routes/api.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }));
  app.use(express.json({ limit: '100kb' }));

  // Acceso opcional por token (recomendado si se expone fuera de localhost)
  app.use('/api', (req, res, next) => {
    const token = process.env.ACCESS_TOKEN;
    if (!token || req.path === '/health') return next();
    if (req.get('authorization') === `Bearer ${token}`) return next();
    res.status(401).json({ error: 'No autorizado' });
  });

  app.use('/api', createApiRouter());
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

  // Producción: sirve el frontend compilado
  const dist = path.resolve(here, '../../client/dist');
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) console.error('[error]', err.code || '', err.message);
    // Nunca se devuelven detalles internos ni claves en los errores.
    res.status(status).json({ error: status === 500 ? 'Error interno del servidor' : err.message, code: err.code });
  });

  return app;
}
