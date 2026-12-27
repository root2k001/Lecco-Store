import { afterEach, describe, expect, it } from 'vitest';
import { BackendDormidoError, mantenerUltimaVersionSi } from './apiServidor.js';

describe('mantenerUltimaVersionSi', () => {
    const faseOriginal = process.env.NEXT_PHASE;
    afterEach(() => {
        if (faseOriginal === undefined) delete process.env.NEXT_PHASE;
        else process.env.NEXT_PHASE = faseOriginal;
    });

    it('con datos no hace nada', () => {
        delete process.env.NEXT_PHASE;
        expect(() => mantenerUltimaVersionSi(false, '/')).not.toThrow();
    });

    it('sin datos en producción lanza para que Next conserve la última página buena', () => {
        delete process.env.NEXT_PHASE;
        expect(() => mantenerUltimaVersionSi(true, '/Lentes')).toThrow(BackendDormidoError);
    });

    it('sin datos durante el build no lanza (la página se genera vacía, como en CI)', () => {
        process.env.NEXT_PHASE = 'phase-production-build';
        expect(() => mantenerUltimaVersionSi(true, '/')).not.toThrow();
    });
});
