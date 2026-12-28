import * as Sentry from '@sentry/nextjs';

export async function register() {
    if (process.env.NEXT_RUNTIME === 'nodejs') {
        await import('../sentry.server.config.js');
    }
    if (process.env.NEXT_RUNTIME === 'edge') {
        await import('../sentry.edge.config.js');
    }
}

// Errores de componentes de servidor, rutas y middleware
export const onRequestError = Sentry.captureRequestError;
