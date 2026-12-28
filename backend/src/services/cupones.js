import pkg from '@prisma/client';
import { ESTADOS_SIN_RESERVA } from './estadosPedido.js';

const { Prisma } = pkg;
const CERO = new Prisma.Decimal(0);
// El pedido nunca queda en 0: Mercado Pago no cobra importes nulos
const TOTAL_MINIMO = new Prisma.Decimal(1);

const error = (mensaje) => new Error(`VALIDATION:${mensaje}`);

/**
 * Descuento de un cupón sobre un subtotal (Prisma.Decimal), redondeado a céntimos.
 * Lanza VALIDATION:... si el cupón no se puede aplicar. `usos` = pedidos no cancelados ni vencidos con el cupón;
 * `unidades` = productos en el carrito (sin dato no se comprueba el mínimo de productos).
 */
export const calcularDescuento = (cupon, subtotal, { usos = 0, ahora = new Date(), unidades } = {}) => {
  if (!cupon || !cupon.activo) throw error('El cupón no existe o no está activo.');
  if (cupon.inicio && ahora < cupon.inicio) throw error('El cupón aún no está vigente.');
  if (cupon.fin && ahora > cupon.fin) throw error('El cupón ha caducado.');
  if (cupon.usosMax != null && usos >= cupon.usosMax) throw error('El cupón ya alcanzó su límite de usos.');
  if (cupon.minimoCompra != null && subtotal.lt(cupon.minimoCompra)) {
    throw error(`El cupón requiere una compra mínima de S/ ${Number(cupon.minimoCompra).toFixed(2)}.`);
  }
  if (cupon.minimoProductos != null && unidades != null && unidades < cupon.minimoProductos) {
    const n = cupon.minimoProductos;
    throw error(`El cupón requiere llevar al menos ${n} producto${n === 1 ? '' : 's'}.`);
  }

  const valor = new Prisma.Decimal(cupon.valor);
  let descuento = cupon.tipo === 'porcentaje'
    ? subtotal.mul(valor).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    : valor;
  const maximo = Prisma.Decimal.max(subtotal.sub(TOTAL_MINIMO), CERO);
  if (descuento.gt(maximo)) descuento = maximo;
  return descuento;
};

/** Busca el cupón por código y calcula su descuento con los usos actuales (dentro de una transacción). */
export const aplicarCupon = async (tx, codigo, subtotal, unidades) => {
  const cupon = await tx.cupon.findUnique({ where: { codigo: codigo.trim().toUpperCase() } });
  const usos = cupon?.usosMax != null
    ? await tx.pedido.count({ where: { cuponCodigo: cupon.codigo, estado: { notIn: ESTADOS_SIN_RESERVA } } })
    : 0;
  return { cupon, descuento: calcularDescuento(cupon, subtotal, { usos, unidades }) };
};
