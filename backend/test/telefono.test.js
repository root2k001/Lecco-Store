/**
 * Normalización de teléfonos peruanos. No necesita base de datos.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { esMovilWhatsApp, normalizarTelefonoPeru } from '../src/utils/telefonoPeru.js';

describe('Teléfono Perú', () => {
  it('acepta móviles de 9 dígitos y guarda el formato nacional', () => {
    assert.equal(normalizarTelefonoPeru('999000111'), '999000111');
    assert.equal(normalizarTelefonoPeru('999 000 111'), '999000111');
    assert.equal(normalizarTelefonoPeru('+51 999 000 111'), '999000111');
    assert.equal(normalizarTelefonoPeru('51999000111'), '999000111');
    assert.equal(esMovilWhatsApp('+51 999 000 111'), true);
  });

  it('acepta fijos de Lima y de provincias, incluido Puno (código 51)', () => {
    assert.equal(normalizarTelefonoPeru('01 234 5678'), '12345678');
    assert.equal(normalizarTelefonoPeru('12345678'), '12345678');
    assert.equal(normalizarTelefonoPeru('+51 1 234 5678'), '12345678');
    assert.equal(normalizarTelefonoPeru('054 123456'), '54123456');
    assert.equal(normalizarTelefonoPeru('54123456'), '54123456');
    assert.equal(normalizarTelefonoPeru('51 234567'), '51234567');
    assert.equal(normalizarTelefonoPeru('051 234567'), '51234567');
    assert.equal(normalizarTelefonoPeru('+51 51 234567'), '51234567');
    assert.equal(normalizarTelefonoPeru('5151234567'), '51234567');
    assert.equal(esMovilWhatsApp('12345678'), false);
    assert.equal(esMovilWhatsApp('+51 1 234 5678'), false);
    assert.equal(esMovilWhatsApp('+51 51 234567'), false);
  });

  it('no quita el 51 de Puno cuando el número ya es nacional', () => {
    assert.equal(normalizarTelefonoPeru('51234567'), '51234567');
  });

  it('rechaza vacíos, letras, extranjeros y largos incorrectos', () => {
    for (const valor of [null, '', '   ', 'abcdefghi', '123', '899000111', '99900011', '4412345678', '001999000111']) {
      assert.equal(normalizarTelefonoPeru(valor), null, String(valor));
    }
  });
});
