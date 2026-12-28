// Sentry del backend. Se carga ANTES que la app con `node --import ./instrument.js server.js`
// para que pueda instrumentar Express, http y fetch. Solo se activa si existe SENTRY_DSN
// (definida en Render): en local y en los tests no envía nada.
import 'dotenv/config';
import * as Sentry from '@sentry/node';

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || 'development',
    release: process.env.RENDER_GIT_COMMIT,

    // Rendimiento: 20 % de las peticiones (bajar a 0.1 al acabar la prueba de Sentry)
    tracesSampleRate: 0.2,

    // Las rutas capturan sus errores y hacen console.error antes de responder 500:
    // así también llegan a Sentry sin tocar cada ruta.
    integrations: [Sentry.captureConsoleIntegration({ levels: ['error'] })],

    // Sin datos personales: ni usuario, ni cookies, ni cuerpos (contraseñas, direcciones, teléfonos)
    dataCollection: { userInfo: false, cookies: false, httpBodies: [] }
  });
}
