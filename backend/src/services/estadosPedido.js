// Estados en los que el pedido ya no aparta stock ni cuenta como compra.
// "vencido": pedido de WhatsApp que nadie confirmó a tiempo; se conserva para poder retomarlo.
export const ESTADOS_SIN_RESERVA = ['cancelado', 'vencido'];

export const reservaStock = (estado) => !ESTADOS_SIN_RESERVA.includes(estado);
