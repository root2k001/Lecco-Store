// Sentry en el servidor de Next.js (SSR/ISR, runtime Node). Se carga desde src/instrumentation.js.
import * as Sentry from '@sentry/nextjs';

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
    Sentry.init({
        dsn,
        environment: process.env.VERCEL_ENV || process.env.NODE_ENV,
        tracesSampleRate: 0.2,
        // Aviso esperado cuando Render está dormido: Next mantiene la última página buena
        ignoreErrors: ['BackendDormidoError', /^Backend dormido/],
        dataCollection: { userInfo: false, cookies: false, httpBodies: [] }
    });
}
