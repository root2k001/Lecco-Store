import prisma from '../prisma.js';
import { HORAS_EXPIRACION } from './mercadoPagoService.js';

// Margen sobre la caducidad del checkout de Mercado Pago antes de liberar el stock
export const HORAS_MARGEN = 1;
const INTERVALO_MS = 30 * 60 * 1000;

/**
 * Cancela los pedidos de Mercado Pago que nunca se pagaron y devuelve su stock.
 * Candidatos: pendientes, más viejos que la caducidad del checkout + margen, y
 * sin pago aprobado. Un pago "en proceso" (mpPagoId con estadoPago pendiente)
 * puede aprobarse aún, así que se respeta.
 * Cada pedido se cancela con un updateMany condicionado: si un webhook lo
 * aprueba a la vez, no se cancela ni se devuelve stock dos veces.
 * @returns {Promise<number[]>} ids de los pedidos cancelados
 */
export const cancelarPedidosMPCaducados = async (ahora = new Date()) => {
  const limite = new Date(ahora.getTime() - (HORAS_EXPIRACION + HORAS_MARGEN) * 3600 * 1000);
  const candidatos = await prisma.pedido.findMany({
    where: {
      metodoPago: 'mercadopago',
      estado: 'pendiente',
      creadoEn: { lt: limite },
      OR: [
        { estadoPago: 'rechazado' },
        { estadoPago: 'pendiente', mpPagoId: null }
      ]
    },
    select: { id: true, estadoPago: true, items: { select: { productoId: true, cantidad: true } } }
  });

  const cancelados = [];
  for (const pedido of candidatos) {
    const cancelado = await prisma.$transaction(async (tx) => {
      const { count } = await tx.pedido.updateMany({
        where: { id: pedido.id, estado: 'pendiente', estadoPago: pedido.estadoPago },
        data: { estado: 'cancelado', estadoPago: 'rechazado', mpDetalleEstado: 'checkout_expirado' }
      });
      if (count === 0) return false;
      for (const item of pedido.items) {
        await tx.producto.update({ where: { id: item.productoId }, data: { stock: { increment: item.cantidad } } });
      }
      return true;
    });
    if (cancelado) cancelados.push(pedido.id);
  }
  if (cancelados.length) {
    console.log(`[Pedidos] Cancelados por checkout de Mercado Pago caducado: #${cancelados.join(', #')}`);
  }
  return cancelados;
};

/**
 * Marca como "vencido" los pedidos de WhatsApp que nadie confirmó y devuelve su stock.
 * El pedido se conserva con el contacto del cliente para poder retomarlo desde el panel.
 * Apagado por defecto: solo actúa si HORAS_RESERVA_WHATSAPP es un número mayor que 0.
 * Un pedido confirmado por el admin pasa a "procesando" y ya no se toca.
 * @returns {Promise<number[]>} ids de los pedidos vencidos
 */
export const vencerPedidosWhatsApp = async (ahora = new Date()) => {
  const horas = Number(process.env.HORAS_RESERVA_WHATSAPP);
  if (!(horas > 0)) return [];
  const candidatos = await prisma.pedido.findMany({
    where: { metodoPago: 'whatsapp', estado: 'pendiente', creadoEn: { lt: new Date(ahora.getTime() - horas * 3600 * 1000) } },
    select: { id: true, items: { select: { productoId: true, cantidad: true } } }
  });
  const vencidos = [];
  for (const pedido of candidatos) {
    const vencido = await prisma.$transaction(async (tx) => {
      const { count } = await tx.pedido.updateMany({ where: { id: pedido.id, estado: 'pendiente' }, data: { estado: 'vencido' } });
      if (count === 0) return false;
      for (const item of pedido.items) {
        await tx.producto.update({ where: { id: item.productoId }, data: { stock: { increment: item.cantidad } } });
      }
      return true;
    });
    if (vencido) vencidos.push(pedido.id);
  }
  if (vencidos.length) {
    console.log(`[Pedidos] Vencidos por no confirmarse en WhatsApp: #${vencidos.join(', #')}`);
  }
  return vencidos;
};

// Revisión periódica (al arrancar y cada 30 min). unref: no impide el apagado.
export const iniciarLimpiezaPedidos = () => {
  const ejecutar = () => {
    for (const limpiar of [cancelarPedidosMPCaducados, vencerPedidosWhatsApp]) {
      limpiar().catch((e) => console.error('[Pedidos] Error al liberar pedidos caducados:', e));
    }
  };
  ejecutar();
  return setInterval(ejecutar, INTERVALO_MS).unref();
};
