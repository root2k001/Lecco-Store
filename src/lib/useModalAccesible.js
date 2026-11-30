'use client';

import { useEffect, useRef } from 'react';

/**
 * Comportamiento accesible común a los modales:
 *  - Escape cierra el modal.
 *  - Al abrirse, el foco pasa al diálogo (lectores de pantalla y teclado empiezan dentro).
 *  - Al cerrarse, el foco vuelve al elemento que lo abrió.
 *
 * Uso: const ref = useModalAccesible(onClose, abierto);
 *      <div ref={ref} role="dialog" aria-modal="true" tabIndex={-1} ...>
 */
export function useModalAccesible(onClose, abierto = true) {
    const ref = useRef(null);
    // La última versión de onClose, sin re-ejecutar el efecto en cada render
    const cerrarRef = useRef(onClose);

    useEffect(() => {
        cerrarRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        if (!abierto) return undefined;

        const previo = document.activeElement;
        ref.current?.focus({ preventScroll: true });

        const alPulsar = (e) => {
            if (e.key === 'Escape') cerrarRef.current?.();
        };
        document.addEventListener('keydown', alPulsar);

        return () => {
            document.removeEventListener('keydown', alPulsar);
            if (previo && typeof previo.focus === 'function' && document.contains(previo)) {
                previo.focus({ preventScroll: true });
            }
        };
    }, [abierto]);

    return ref;
}
