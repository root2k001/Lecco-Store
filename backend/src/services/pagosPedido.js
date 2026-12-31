import * as Sentry from '@sentry/node';
import prisma from '../prisma.js';
import { obtenerPago, mapearEstadoPago } from './mercadoPagoService.js';
import { enviarConfirmacionPedido } from './correosPedido.js';
import { reservaStock } from './estadosPedido.js';

const MAX_REINTENTOS = 3;

const resultadoDe = (pedidoId, pedido) => ({
  pedidoId,
  estadoPago: pedido.estadoPago,
  estado: pedido.estado,
  detalle: pedido.mpDetalleEstado ?? null
});

/**
 * Sincroniza un pago de Mercado Pago con su pedido. Idempotente: se puede
 * llamar desde el webhook y desde la página de retorno sin efectos duplicados.
 * El estado SIEMPRE se lee de la API de MP (nunca de lo que envía el cliente).
 * Las escrituras se condicionan al estado de pago y al estado del pedido leídos:
 * si el pedido se canceló, venció o ya tenía otro cobro, se relee y se aplica la misma regla.
 * @returns {Promise<{ pedidoId: number, estadoPago: string, estado: string } | null>}
 */
export const sincronizarPagoMercadoPago = async (pagoId) => {
  const pago = await obtenerPago(pagoId);
  const pedidoId = Number.parseInt(pago?.external_reference, 10);
  if (!Number.isInteger(pedidoId) || pedidoId <= 0) return null;
  return aplicarPagoAlPedido(pago, pedidoId);
};

const aplicarPagoAlPedido = async (pago, pedidoId, intento = 0) => {
  const pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
  if (!pedido || pedido.metodoPago !== 'mercadopago') return null;

  const idPago = String(pago.id);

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

  // Pago aprobado de un pedido ya cancelado o vencido: su stock se devolvió, así que
  // no pasa a preparación; queda en revisión para el admin.
  if (estadoPago === 'aprobado' && !reservaStock(pedido.estado)) {
    console.error(`[MercadoPago] Pago ${idPago} aprobado para el pedido #${pedidoId}, que está ${pedido.estado}.`);
    Sentry.captureMessage(
      pedido.estado === 'cancelado' ? 'Pago aprobado de un pedido cancelado' : 'Pago aprobado de un pedido vencido',
      { level: 'error', extra: { pedidoId, pagoId: idPago, estado: pedido.estado } }
    );
    estadoPago = 'revision';
  }

  // Un intento de OTRO pago no pisa un cobro ya registrado (aprobado, revisión o
  // reembolso). Si el segundo también cobró, se deja el primero y se avisa: guardar
  // ambos ids exigiría otra columna.
  const cobroRegistrado = pedido.estadoPago === 'aprobado' || pedido.estadoPago === 'revision' || pedido.estadoPago === 'reembolsado';
  if (cobroRegistrado && pedido.mpPagoId && pedido.mpPagoId !== idPago) {
    if (estadoPago === 'aprobado' || estadoPago === 'revision') {
      console.error(`[MercadoPago] Pago ${idPago} aprobado para el pedido #${pedidoId}, que ya tiene el cobro ${pedido.mpPagoId} en ${pedido.estadoPago}.`);
      Sentry.captureMessage('Segundo cobro de Mercado Pago sobre un pedido ya cobrado', {
        level: 'error',
        extra: { pedidoId, pagoId: idPago, pagoRegistrado: pedido.mpPagoId, estadoPago: pedido.estadoPago }
      });
    }
    return resultadoDe(pedidoId, pedido);
  }

  // Motivo que da MP (cc_rejected_high_risk, cc_rejected_insufficient_amount, accredited...)
  const detalle = pago.status_detail ? String(pago.status_detail).slice(0, 80) : null;

  const data = { estadoPago, mpPagoId: idPago, mpDetalleEstado: detalle };
  // Pago confirmado → el pedido pasa a preparación
  if (estadoPago === 'aprobado' && pedido.estado === 'pendiente') data.estado = 'procesando';

  const cambio = data.estadoPago !== pedido.estadoPago || idPago !== pedido.mpPagoId || detalle !== pedido.mpDetalleEstado;
  const reintentar = async () => {
    if (intento + 1 >= MAX_REINTENTOS) {
      const actual = await prisma.pedido.findUnique({ where: { id: pedidoId } });
      return actual ? resultadoDe(pedidoId, actual) : null;
    }
    return aplicarPagoAlPedido(pago, pedidoId, intento + 1);
  };

  if (estadoPago === 'aprobado' && pedido.estadoPago !== 'aprobado') {
    // Primera aprobación: condicionada al estado de pago y al estado del pedido leídos.
    // Si el webhook y la página de retorno llegan a la vez, solo uno confirma por correo.
    // Si entretanto otro cobro dejó el pedido en revisión, o se canceló o venció, se relee.
    const { count } = await prisma.pedido.updateMany({
      where: { id: pedidoId, estadoPago: pedido.estadoPago, estado: pedido.estado },
      data
    });
    if (count === 1) enviarConfirmacionPedido(pedidoId, { pagado: true });
    else return reintentar();
  } else if (cambio || data.estado) {
    // El resto de escrituras también exige el estado de pago leído: un rechazo
    // simultáneo no pisa una aprobación, y un reembolso del mismo pago sí entra.
    const where = { id: pedidoId, estadoPago: pedido.estadoPago };
    if (data.estado) where.estado = pedido.estado;
    const { count } = await prisma.pedido.updateMany({ where, data });
    if (count === 0) return reintentar();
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
