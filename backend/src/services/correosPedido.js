import prisma from '../prisma.js';
import { enviarEmail, urlFrontend } from './emailService.js';
import { plantillaConfirmacionPedido } from './emailTemplates.js';

/**
 * Envía al cliente la confirmación de su pedido (o del pago aprobado con Mercado Pago).
 * Solo pedidos de usuarios con cuenta: los de invitado no guardan correo.
 * Nunca lanza: un fallo de correo no debe afectar al pedido ni al webhook.
 */
export const enviarConfirmacionPedido = async (pedidoId, { pagado = false } = {}) => {
  try {
    const pedido = await prisma.pedido.findUnique({
      where: { id: pedidoId },
      include: { usuario: { select: { nombre: true, email: true } }, items: { include: { producto: { select: { nombre: true } } } } }
    });
    if (!pedido?.usuario?.email) return false;
    await enviarEmail({
      to: pedido.usuario.email,
      subject: pagado ? `Pago confirmado – Pedido #${pedido.id} | Lecco Store` : `Recibimos tu pedido #${pedido.id} | Lecco Store`,
      html: plantillaConfirmacionPedido({
        pedidoId: pedido.id,
        clienteNombre: pedido.usuario.nombre,
        items: pedido.items,
        total: pedido.total,
        pagado,
        enlacePerfil: `${urlFrontend()}/perfil`
      })
    });
    return true;
  } catch (err) {
    console.warn(`[Email] No se pudo enviar la confirmación del pedido #${pedidoId}:`, err.message);
    return false;
  }
};
