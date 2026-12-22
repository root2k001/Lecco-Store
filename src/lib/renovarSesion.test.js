import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renovarSesion, marcarRenovada, RENOVAR_CADA_MS } from './renovarSesion.js';

describe('renovarSesion', () => {
    beforeEach(() => {
        localStorage.clear();
        vi.useFakeTimers({ toFake: ['Date'] });
        globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true }));
    });
    afterEach(() => { vi.useRealTimers(); });

    it('no repite la renovación si otra pestaña la acaba de hacer', async () => {
        marcarRenovada();
        await renovarSesion();
        expect(globalThis.fetch).not.toHaveBeenCalled();
    });

    it('renueva cuando pasó el intervalo y lo deja anotado', async () => {
        marcarRenovada();
        vi.setSystemTime(Date.now() + RENOVAR_CADA_MS);
        await renovarSesion();
        await renovarSesion();
        expect(globalThis.fetch).toHaveBeenCalledTimes(1);
        expect(globalThis.fetch).toHaveBeenCalledWith('/api/usuarios/refresh', { method: 'POST', credentials: 'include' });
    });
});
