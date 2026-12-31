import { describe, it, expect } from 'vitest';
import { esMovilWhatsApp, normalizarTelefonoPeru } from './telefonoPeru.js';

describe('Teléfono Perú en el cliente', () => {
    it('normaliza móviles y fijos, incluido Puno y el prefijo +51', () => {
        expect(normalizarTelefonoPeru('+51 999 000 111')).toBe('999000111');
        expect(normalizarTelefonoPeru('01 234 5678')).toBe('12345678');
        expect(normalizarTelefonoPeru('51234567')).toBe('51234567');
        expect(normalizarTelefonoPeru('+51 51 234567')).toBe('51234567');
        expect(normalizarTelefonoPeru('abcdefghi')).toBeNull();
        expect(esMovilWhatsApp('+51 900 000 000')).toBe(true);
        expect(esMovilWhatsApp('+51 1 234 5678')).toBe(false);
    });
});
