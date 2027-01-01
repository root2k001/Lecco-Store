/**
 * Teléfonos de Perú (Plan Técnico Fundamental de Numeración, MTC / OSIPTEL):
 * - móvil: 9 dígitos, empieza por 9 (área virtual móvil);
 * - fijo: 8 dígitos nacionales (código de área + abonado), sin el 0 de larga distancia.
 * Lima y Callao usan el código 1; Puno usa 51, que no debe confundirse con el prefijo de país +51.
 */

export const MENSAJE_TELEFONO = 'Escribe un celular de 9 dígitos o un fijo con código de ciudad (ej. 01 234 5678).';

// Códigos de departamento del plan de numeración (Lima/Callao = 1, de un dígito)
const AREAS_FIJO = new Set([
    '41', '42', '43', '44',
    '51', '52', '53', '54', '56',
    '61', '62', '63', '64', '65', '66', '67',
    '72', '73', '74', '76',
    '82', '83', '84'
]);

export const esMovilPeru = (nacional) => /^9\d{8}$/.test(nacional);

export const esFijoPeru = (nacional) => {
    if (!/^\d{8}$/.test(nacional)) return false;
    if (nacional.startsWith('1')) return true;
    return AREAS_FIJO.has(nacional.slice(0, 2));
};

const esNacionalCompleto = (digitos) => esMovilPeru(digitos) || esFijoPeru(digitos);

/** Devuelve el número nacional (solo dígitos) o null si no es un móvil o fijo peruano. */
export const normalizarTelefonoPeru = (valor) => {
    if (valor == null) return null;
    let digitos = String(valor).replace(/\D/g, '');
    if (!digitos) return null;

    // Prefijo internacional 00
    if (digitos.startsWith('00')) digitos = digitos.slice(2);

    // Quitar 51 solo si lo que queda ya es un número nacional completo (así Puno 51xxxxxx no se rompe)
    if (digitos.startsWith('51') && esNacionalCompleto(digitos.slice(2))) {
        digitos = digitos.slice(2);
    }

    // Quitar el 0 de larga distancia nacional
    if (digitos.startsWith('0') && esNacionalCompleto(digitos.slice(1))) {
        digitos = digitos.slice(1);
    }

    return esNacionalCompleto(digitos) ? digitos : null;
};

export const esMovilWhatsApp = (valor) => {
    const nacional = normalizarTelefonoPeru(valor);
    return Boolean(nacional && esMovilPeru(nacional));
};
