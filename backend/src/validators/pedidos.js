import { z } from 'zod';
import { SLUG_REGEX } from './campanas.js';
import { MENSAJE_TELEFONO, normalizarTelefonoPeru } from '../utils/telefonoPeru.js';

// Topes por pedido: crear uno aparta stock al instante, también a invitados
export const MAX_UNIDADES_PRODUCTO = 10;
export const MAX_UNIDADES_PEDIDO = 20;

const textoObligatorio = (mensaje, max, mensajeMax) => z.preprocess(
  (v) => (v == null ? '' : v),
  z.string({ error: mensaje }).trim().min(1, mensaje).max(max, mensajeMax)
);

// El mismo producto puede llegar en varias líneas: el tope de 10 aplica al total agrupado
export const agruparItemsPedido = (items) => {
  const porProducto = new Map();
  for (const item of items) {
    const previo = porProducto.get(item.productoId);
    if (previo) previo.cantidad += item.cantidad;
    else porProducto.set(item.productoId, { productoId: item.productoId, cantidad: item.cantidad });
  }
  return [...porProducto.values()];
};

export const crearPedidoSchema = z.object({
  items: z.array(
    z.object({
      productoId: z.number({ required_error: 'ID de producto requerido' }).int().positive('ID de producto inválido'),
      cantidad: z.number({ required_error: 'Cantidad requerida' }).int().positive('La cantidad debe ser mayor a 0')
    })
  ).min(1, 'El pedido debe contener al menos un producto.')
    .transform(agruparItemsPedido)
    .refine((items) => items.every((i) => i.cantidad <= MAX_UNIDADES_PRODUCTO),
      `Máximo ${MAX_UNIDADES_PRODUCTO} unidades por producto. Para compras grandes, escríbenos por WhatsApp.`)
    .refine((items) => items.reduce((n, i) => n + i.cantidad, 0) <= MAX_UNIDADES_PEDIDO,
      `Máximo ${MAX_UNIDADES_PEDIDO} unidades por pedido. Para compras grandes, escríbenos por WhatsApp.`),
  direccion: textoObligatorio('Escribe la dirección de entrega.', 255, 'La dirección es demasiado larga.'),
  ciudad: textoObligatorio('Escribe la ciudad o distrito de entrega.', 100, 'La ciudad es demasiado larga.'),
  codigoPostal: z.string().trim().max(20, 'El código postal es demasiado largo.').optional().nullable().or(z.literal('')),
  telefono: z.preprocess(
    (v) => (v == null ? '' : v),
    z.string({ error: MENSAJE_TELEFONO }).trim().min(1, MENSAJE_TELEFONO).max(30, 'El teléfono es demasiado largo.')
      .transform((valor, ctx) => {
        const nacional = normalizarTelefonoPeru(valor);
        if (!nacional) {
          ctx.addIssue({ code: 'custom', message: MENSAJE_TELEFONO });
          return z.NEVER;
        }
        return nacional;
      })
  ),
  // utm_campaign con el que llegó el cliente (ej. desde un correo de Brevo). Si no es válido, se ignora.
  origenCampana: z.string().trim().toLowerCase().max(60).regex(SLUG_REGEX).optional().nullable().catch(null),
  // Cómo se paga: coordinando por WhatsApp (por defecto) o con Mercado Pago
  metodoPago: z.enum(['whatsapp', 'mercadopago'], { message: 'Método de pago no válido.' }).default('whatsapp'),
  // Cupón de descuento (opcional): se valida y se calcula en el servidor
  cupon: z.string().trim().toUpperCase().max(30).optional().nullable().or(z.literal(''))
});

// Retorno desde Mercado Pago: el id del pago se consulta en MP, nunca se confía en el estado del cliente
export const confirmarPagoSchema = z.object({
  pagoId: z.union([z.string(), z.number()])
    .transform(v => String(v).trim())
    .pipe(z.string().regex(/^\d{1,20}$/, 'ID de pago inválido.'))
});

export const actualizarEstadoPedidoSchema = z.object({
  estado: z.enum(['pendiente', 'procesando', 'enviado', 'entregado', 'cancelado'], {
    errorMap: () => ({ message: 'Estado no válido. Los estados permitidos son: pendiente, procesando, enviado, entregado, cancelado.' })
  }),
  motivo: z.string().trim().max(500, 'El motivo es demasiado largo.').optional().nullable().or(z.literal(''))
});

// Solo el panel de administración envía esta marca; el checkout público no la acepta.
export const actualizarPruebaPedidoSchema = z.object({
  esPrueba: z.boolean({ message: 'Indica si el pedido es de prueba.' })
});
