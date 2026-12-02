import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import * as Sentry from '@sentry/node';

import productosRoutes from './routes/productos.js';
import usuariosRoutes from './routes/usuarios.js';
import pedidosRoutes from './routes/pedidos.js';
import historialRoutes from './routes/historial.js';

import statsRoutes from './routes/stats.js';
import uploadRoutes from './routes/upload.js';
import newsletterRoutes from './routes/newsletter.js';
import webhooksRoutes from './routes/webhooks.js';
import campanasRoutes from './routes/campanas.js';
import cuponesRoutes from './routes/cupones.js';
import resenasRoutes from './routes/resenas.js';

const app = express();

// Render (y cualquier proxy delante) pone la IP real en X-Forwarded-For: necesario para
// que express-rate-limit limite por cliente y no por la IP del proxy
app.set('trust proxy', 1);

// Middlewares
app.use(helmet()); // Headers de seguridad HTTP
app.use(cookieParser()); // Parseo de cookies

// Configuración flexible de orígenes permitidos (soporta Docker, localhost y producción)
const rawFrontendOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

const defaultDevOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:80', 'http://localhost:3000'];
const allowedOrigins = [
  ...rawFrontendOrigins,
  ...(process.env.NODE_ENV !== 'production' ? defaultDevOrigins : [])
];

app.use(cors({
  origin: (origin, callback) => {
    // Permitir peticiones sin header Origin (Postman, curl, backend-to-backend, etc.)
    if (!origin) return callback(null, true);

    const normalizedOrigin = origin.replace(/\/$/, '');
    if (allowedOrigins.includes(normalizedOrigin) || allowedOrigins.includes('*')) {
      return callback(null, true);
    }

    return callback(null, false);
  },
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));// para que el servidor entienda los datos enviados del front 


// Rutas
app.use('/api/productos', productosRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/pedidos', pedidosRoutes);
app.use('/api/historial', historialRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/newsletter', newsletterRoutes);
app.use('/api/webhooks', webhooksRoutes);
app.use('/api/campanas', campanasRoutes);
app.use('/api/cupones', cuponesRoutes);
app.use('/api/resenas', resenasRoutes);


// Ruta de prueba
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Lecco API funcionando' });
});

// Rutas inexistentes: JSON en vez de la página HTML por defecto de Express
app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

// Envía a Sentry los errores no manejados (5xx) antes del manejador propio
Sentry.setupExpressErrorHandler(app);

// Middleware global de errores
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || err.statusCode || 500;
  // Errores del cliente (p. ej. JSON mal formado → 400) no son fallos del servidor
  if (status >= 500) console.error('Error no manejado:', err);
  res.status(status).json({
    error: status < 500
      ? (err.expose ? err.message : 'Petición inválida')
      : process.env.NODE_ENV === 'production' ? 'Error interno del servidor' : err.message
  });
});

export default app;
