// Renueva la sesión (cookie de 15 min) usando el refresh token, sin duplicar la petición
// entre pestañas: el refresh token es de un solo uso y dos a la vez cerrarían la sesión.
export const RENOVAR_CADA_MS = 5 * 60 * 1000;
const CLAVE = 'lecco-sesion-renovada';

const ultimaRenovacion = () => {
    try { return Number(localStorage.getItem(CLAVE)) || 0; } catch { return 0; }
};

export const marcarRenovada = () => {
    try { localStorage.setItem(CLAVE, String(Date.now())); } catch { /* sin almacenamiento: se renueva igual */ }
};

const renovar = async () => {
    // Otra pestaña acaba de hacerlo
    if (Date.now() - ultimaRenovacion() < RENOVAR_CADA_MS - 1000) return;
    try {
        const res = await fetch('/api/usuarios/refresh', { method: 'POST', credentials: 'include' });
        if (res.ok) marcarRenovada();
    } catch { /* sin conexión: se reintenta en el siguiente ciclo */ }
};

export const renovarSesion = () => (
    typeof navigator !== 'undefined' && navigator.locks
        ? navigator.locks.request(CLAVE, renovar)
        : renovar()
);
