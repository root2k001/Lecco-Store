const SIETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;
// Mismo criterio que /api/stats: un pedido cuenta como venta cuando está confirmado
const CONFIRMADOS = ['procesando', 'enviado', 'entregado'];

export const ventasUltimos7Dias = (pedidos, ahora = Date.now()) => pedidos
  .filter(p => CONFIRMADOS.includes(p.estado) && ahora - new Date(p.creadoEn).getTime() < SIETE_DIAS_MS)
  .reduce((total, p) => total + Number(p.total), 0);

// Enlace para escribir al cliente. Los celulares peruanos (9 dígitos) llevan el prefijo 51.
export const enlaceWhatsAppCliente = (pedido) => {
  const digitos = String(pedido.telefono || '').replace(/\D/g, '');
  const numero = /^9\d{8}$/.test(digitos) ? `51${digitos}` : digitos;
  if (numero.length < 10) return null;
  const mensaje = pedido.estado === 'vencido'
    ? `Hola, te escribimos de Lecco. Tu pedido #${pedido.id} quedó sin confirmar. ¿Quieres retomarlo?`
    : `Hola, te escribimos de Lecco por tu pedido #${pedido.id}.`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
};
