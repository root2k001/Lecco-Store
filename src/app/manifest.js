import { SITE_NAME, SITE_DESCRIPCION } from '../lib/sitio.js';

// Manifest web: nombre e iconos al añadir la tienda a la pantalla de inicio del móvil
export default function manifest() {
    return {
        name: SITE_NAME,
        short_name: 'Lecco',
        description: SITE_DESCRIPCION,
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#111111',
        lang: 'es-PE',
        icons: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/lecco.svg', sizes: 'any', type: 'image/svg+xml' }
        ]
    };
}
