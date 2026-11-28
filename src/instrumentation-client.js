// Sentry en el navegador. Solo se activa si existe NEXT_PUBLIC_SENTRY_DSN
// (definida en Vercel para producción): en local y en los tests no envía nada.
import * as Sentry from '@sentry/nextjs';

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
    Sentry.init({
        dsn,
        environment: process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.NODE_ENV,

        // Rendimiento: 20 % de las navegaciones (bajar a 0.1 al acabar la prueba de Sentry)
        tracesSampleRate: 0.2,

        // Session Replay: 10 % de las sesiones y todas las que tienen un error.
        // Por defecto oculta todo el texto y bloquea imágenes y vídeos (sin datos personales).
        integrations: [Sentry.replayIntegration()],
        replaysSessionSampleRate: 0.1,
        replaysOnErrorSampleRate: 1.0,

        // Sin datos personales: ni usuario, ni cookies, ni cuerpos de las peticiones
        dataCollection: { userInfo: false, cookies: false, httpBodies: [] }
    });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
