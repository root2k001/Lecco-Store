import * as Sentry from '@sentry/node';
import prisma from '../prisma.js';
import { obtenerPago, mapearEstadoPago } from './mercadoPagoService.js';
import { enviarConfirmacionPedido } from './correosPedido.js';

/**
 * Sincroniza un pago de Mercado Pago con su pedido. Idempotente: se puede
 * llamar desde el webhook y desde la página de retorno sin efectos duplicados.
 * El estado SIEMPRE se lee de la API de MP (nunca de lo que envía el cliente).
 * @returns {Promise<{ pedidoId: number, estadoPago: string, estado: string } | null>}
 */
export const sincronizarPagoMercadoPago = async (pagoId) => {
  const pago = await obtenerPago(pagoId);
  const pedidoId = Number.parseInt(pago?.external_reference, 10);
  if (!Number.isInteger(pedidoId) || pedidoId <= 0) return null;

  const pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
  if (!pedido || pedido.metodoPago !== 'mercadopago') return null;

  const idPago = String(pago.id);
  const resultado = { pedidoId, estadoPago: pedido.estadoPago, estado: pedido.estado, detalle: pedido.mpDetalleEstado ?? null };

  // Un pedido puede tener varios intentos: un intento posterior fallido no pisa uno aprobado
  if (pedido.estadoPago === 'aprobado' && pedido.mpPagoId && pedido.mpPagoId !== idPago) {
    return resultado;
  }

  let estadoPago = mapearEstadoPago(pago.status);

  // Defensa extra: el importe cobrado debe cubrir el total del pedido
  if (estadoPago === 'aprobado') {
    const montoOk = Number(pago.transaction_amount) + 0.009 >= Number(pedido.total);
    const monedaOk = !pago.currency_id || pago.currency_id === 'PEN';
    if (!montoOk || !monedaOk) {
      console.error(`[MercadoPago] Pago ${idPago} del pedido #${pedidoId} no coincide con el total (${pago.transaction_amount} ${pago.currency_id} vs ${pedido.total}).`);
      estadoPago = 'revision';
    }
  }

  // Pago aprobado de un pedido ya cancelado (p. ej. por checkout caducado): su stock se
  // devolvió, así que no pasa a preparación; queda en revisión para el admin.
  if (estadoPago === 'aprobado' && pedido.estado === 'cancelado') {
    console.error(`[MercadoPago] Pago ${idPago} aprobado para el pedido #${pedidoId}, que está cancelado.`);
    Sentry.captureMessage('Pago aprobado de un pedido cancelado', { level: 'error', extra: { pedidoId, pagoId: idPago } });
    estadoPago = 'revision';
  }

  // Motivo que da MP (cc_rejected_high_risk, cc_rejected_insufficient_amount, accredited...)
  const detalle = pago.status_detail ? String(pago.status_detail).slice(0, 80) : null;

  const data = { estadoPago, mpPagoId: idPago, mpDetalleEstado: detalle };
  // Pago confirmado → el pedido pasa a preparación
  if (estadoPago === 'aprobado' && pedido.estado === 'pendiente') data.estado = 'procesando';

  const cambio = data.estadoPago !== pedido.estadoPago || idPago !== pedido.mpPagoId || detalle !== pedido.mpDetalleEstado;
  if (estadoPago === 'aprobado' && pedido.estadoPago !== 'aprobado') {
    // Primera aprobación: update condicionado para que, si el webhook y la página de retorno
    // llegan a la vez, solo uno confirme el pedido por correo (fire-and-forget)
    const { count } = await prisma.pedido.updateMany({ where: { id: pedidoId, estadoPago: { not: 'aprobado' } }, data });
    if (count === 1) enviarConfirmacionPedido(pedidoId, { pagado: true });
  } else if (cambio || data.estado) {
    await prisma.pedido.update({ where: { id: pedidoId }, data });
  }

  // Un rechazo no es un error del código, pero conviene verlo: log y aviso en Sentry agrupado por motivo
  if (cambio && estadoPago === 'rechazado') {
    console.warn(`[MercadoPago] Pago ${idPago} del pedido #${pedidoId} rechazado: ${detalle || 'sin detalle'}`);
    Sentry.captureMessage(`Pago de Mercado Pago rechazado: ${detalle || 'sin detalle'}`, {
      level: 'warning',
      fingerprint: ['mp-pago-rechazado', detalle || 'sin-detalle'],
      tags: { mp_status_detail: detalle || 'sin-detalle' },
      extra: { pedidoId, pagoId: idPago }
    });
  }

  return { pedidoId, estadoPago, estado: data.estado || pedido.estado, detalle };
};
