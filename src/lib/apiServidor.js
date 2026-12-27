import { BACKEND_URL } from './backendUrl.js';

/**
 * GET al backend desde componentes de servidor (SSR/ISR).
 * Si el backend no responde (p. ej. Render dormido) devuelve null y la página
 * se renderiza igual: los componentes cliente vuelven a pedir los datos.
 */
export async function apiServidor(ruta, { revalidate = 60 } = {}) {
    try {
        const res = await fetch(`${BACKEND_URL}${ruta}`, {
            next: { revalidate },
            signal: AbortSignal.timeout(8000)
        });
        if (!res.ok) return null;
        return await res.json();
    } catch {
        return null;
    }
}

/**
 * Como apiServidor, pero solo devuelve null si el recurso NO existe (404).
 * Ante un fallo del backend lanza un error: con ISR, Next mantiene la última
 * versión buena de la página en vez de publicar un 404 falso.
 */
export async function apiServidorEstricto(ruta, { revalidate = 60 } = {}) {
    const res = await fetch(`${BACKEND_URL}${ruta}`, {
        next: { revalidate },
        signal: AbortSignal.timeout(8000)
    });
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) throw new Error(`Backend respondió ${res.status} en ${ruta}`);
    return res.json();
}

/**
 * Render (plan gratuito) se duerme tras unos minutos sin visitas y tarda en despertar.
 * Si una regeneración ISR no recibe datos, lanzar este error hace que Next siga
 * sirviendo la última versión buena de la página en vez de guardar una vacía
 * (que obligaba al navegador a esperar a que Render despierte).
 * Durante `next build` no se lanza: sin backend (CI) la página se genera vacía como antes.
 */
export class BackendDormidoError extends Error {
    constructor(ruta) {
        super(`Backend dormido: sin datos para ${ruta}, se mantiene la última versión de la página`);
        this.name = 'BackendDormidoError';
    }
}

export const enBuild = () => process.env.NEXT_PHASE === 'phase-production-build';

export function mantenerUltimaVersionSi(sinDatos, ruta) {
    if (sinDatos && !enBuild()) throw new BackendDormidoError(ruta);
}
