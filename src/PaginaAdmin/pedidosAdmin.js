import { esMovilPeru, normalizarTelefonoPeru } from '../lib/telefonoPeru.js';

const SIETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;
// Mismo criterio que /api/stats: un pedido cuenta como venta cuando está confirmado
const CONFIRMADOS = ['procesando', 'enviado', 'entregado'];

export const ventasUltimos7Dias = (pedidos, ahora = Date.now()) => pedidos
  .filter(p => CONFIRMADOS.includes(p.estado) && ahora - new Date(p.creadoEn).getTime() < SIETE_DIAS_MS)
  .reduce((total, p) => total + Number(p.total), 0);

// Enlace para escribir al cliente. Solo celulares: un fijo (también con +51 antiguo) no tiene WhatsApp.
export const enlaceWhatsAppCliente = (pedido) => {
  const nacional = normalizarTelefonoPeru(pedido.telefono);
  if (!nacional || !esMovilPeru(nacional)) return null;
  const numero = `51${nacional}`;
  const mensaje = pedido.estado === 'vencido'
    ? `Hola, te escribimos de Lecco. Tu pedido #${pedido.id} quedó sin confirmar. ¿Quieres retomarlo?`
    : `Hola, te escribimos de Lecco por tu pedido #${pedido.id}.`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
};
