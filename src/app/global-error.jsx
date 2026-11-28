'use client';

// Error en el layout raíz: lo reporta a Sentry y muestra la página de error por defecto de Next.
import * as Sentry from '@sentry/nextjs';
import NextError from 'next/error';
import { useEffect } from 'react';

export default function GlobalError({ error }) {
    useEffect(() => {
        Sentry.captureException(error);
    }, [error]);

    return (
        <html lang="es">
            <body>
                <NextError statusCode={0} />
            </body>
        </html>
    );
}
