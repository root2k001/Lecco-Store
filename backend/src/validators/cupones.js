import { z } from 'zod';

export const CODIGO_REGEX = /^[A-Z0-9_-]{3,30}$/;

const codigo = z.string().trim().toUpperCase().regex(CODIGO_REGEX, 'El código debe tener de 3 a 30 letras, números, guiones o guiones bajos.');
const fechaOpcional = z.union([z.string().datetime({ offset: true }), z.string().date()])
  .transform((v) => new Date(v)).nullable().optional().or(z.literal('').transform(() => null));

const base = {
  codigo,
  tipo: z.enum(['porcentaje', 'monto'], { message: 'El tipo debe ser porcentaje o monto.' }),
  valor: z.coerce.number().positive('El valor debe ser mayor a 0.'),
  minimoCompra: z.coerce.number().min(0).nullable().optional(),
  minimoProductos: z.coerce.number().int().positive('El mínimo de productos debe ser mayor a 0.').nullable().optional(),
  usosMax: z.coerce.number().int().positive('El límite de usos debe ser mayor a 0.').nullable().optional(),
  inicio: fechaOpcional,
  fin: fechaOpcional,
  activo: z.boolean().optional()
};

const reglas = (d, ctx) => {
  if (d.tipo === 'porcentaje' && d.valor !== undefined && d.valor > 90) {
    ctx.addIssue({ code: 'custom', message: 'El porcentaje no puede superar el 90 %.', path: ['valor'] });
  }
  if (d.inicio && d.fin && d.fin <= d.inicio) {
    ctx.addIssue({ code: 'custom', message: 'La fecha de fin debe ser posterior a la de inicio.', path: ['fin'] });
  }
};

export const crearCuponSchema = z.object(base).superRefine(reglas);
export const actualizarCuponSchema = z.object(base).partial().superRefine(reglas);

// Vista previa en el carrito: el descuento definitivo se recalcula al crear el pedido
export const validarCuponSchema = z.object({
  codigo,
  subtotal: z.coerce.number().positive('Subtotal inválido.'),
  unidades: z.coerce.number().int().positive('Cantidad inválida.').optional()
});
