import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import pkg from '@prisma/client';
import prisma from '../prisma.js';
import { verifyToken, verifyAdmin } from '../middlewares/authMiddleware.js';
import { crearCuponSchema, actualizarCuponSchema, validarCuponSchema } from '../validators/cupones.js';
import { parseId } from '../validators/params.js';
import { aplicarCupon } from '../services/cupones.js';
import { ESTADOS_SIN_RESERVA } from '../services/estadosPedido.js';

const { Prisma } = pkg;
const router = Router();
const CODIGO_DUPLICADO = 'P2002';

// Evita probar códigos a fuerza bruta
const validarLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: 'Demasiados intentos con cupones. Intenta de nuevo más tarde.' }
});

const primerError = (validacion) => validacion.error.issues[0]?.message || 'Datos inválidos';
const registrar = (adminId, accion, detalle) => prisma.historialCambios.create({ data: { adminId, accion, detalle } });

// Vista previa del descuento en el carrito (el definitivo se calcula al crear el pedido)
router.post('/validar', validarLimiter, async (req, res) => {
  const validacion = validarCuponSchema.safeParse(req.body);
  if (!validacion.success) return res.status(400).json({ error: primerError(validacion) });
  try {
    const subtotal = new Prisma.Decimal(validacion.data.subtotal);
    const { cupon, descuento } = await aplicarCupon(prisma, validacion.data.codigo, subtotal, validacion.data.unidades);
    res.json({ codigo: cupon.codigo, tipo: cupon.tipo, valor: Number(cupon.valor), descuento: Number(descuento) });
  } catch (error) {
    if (error.message?.startsWith('VALIDATION:')) return res.status(400).json({ error: error.message.slice(11) });
    console.error('Error validando cupón:', error);
    res.status(500).json({ error: 'No se pudo validar el cupón' });
  }
});

// --- Administración ---

router.get('/', verifyToken, verifyAdmin, async (req, res) => {
  try {
    const [cupones, usos] = await Promise.all([
      prisma.cupon.findMany({ orderBy: { creadoEn: 'desc' } }),
      prisma.pedido.groupBy({
        by: ['cuponCodigo'],
        where: { cuponCodigo: { not: null }, estado: { notIn: ESTADOS_SIN_RESERVA } },
        _count: { _all: true },
        _sum: { descuento: true }
      })
    ]);
    const porCodigo = new Map(usos.map((u) => [u.cuponCodigo, u]));
    res.json(cupones.map((c) => ({
      ...c,
      usos: porCodigo.get(c.codigo)?._count._all ?? 0,
      descuentoTotal: Number(porCodigo.get(c.codigo)?._sum.descuento ?? 0)
    })));
  } catch (error) {
    console.error('Error listando cupones:', error);
    res.status(500).json({ error: 'Error al obtener los cupones' });
  }
});

router.post('/', verifyToken, verifyAdmin, async (req, res) => {
  const validacion = crearCuponSchema.safeParse(req.body);
  if (!validacion.success) return res.status(400).json({ error: primerError(validacion) });
  try {
    const cupon = await prisma.$transaction(async (tx) => {
      const creado = await tx.cupon.create({ data: validacion.data });
      await tx.historialCambios.create({ data: { adminId: req.usuario.id, accion: 'Creación de Cupón', detalle: `Cupón "${creado.codigo}" creado.` } });
      return creado;
    });
    res.status(201).json(cupon);
  } catch (error) {
    if (error.code === CODIGO_DUPLICADO) return res.status(400).json({ error: 'Ya existe un cupón con ese código.' });
    console.error('Error creando cupón:', error);
    res.status(500).json({ error: 'Error al crear el cupón' });
  }
});

router.put('/:id', verifyToken, verifyAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID de cupón inválido' });
  const validacion = actualizarCuponSchema.safeParse(req.body);
  if (!validacion.success) return res.status(400).json({ error: primerError(validacion) });
  try {
    const previo = await prisma.cupon.findUnique({ where: { id } });
    if (!previo) return res.status(404).json({ error: 'Cupón no encontrado' });
    // Porcentaje y fechas se validan también contra los valores guardados
    const final = { ...previo, ...validacion.data };
    if (final.tipo === 'porcentaje' && Number(final.valor) > 90) {
      return res.status(400).json({ error: 'El porcentaje no puede superar el 90 %.' });
    }
    if (final.inicio && final.fin && final.fin <= final.inicio) {
      return res.status(400).json({ error: 'La fecha de fin debe ser posterior a la de inicio.' });
    }
    const [cupon] = await prisma.$transaction([
      prisma.cupon.update({ where: { id }, data: validacion.data }),
      registrar(req.usuario.id, 'Actualización de Cupón', `Cupón "${final.codigo}" actualizado.`)
    ]);
    res.json(cupon);
  } catch (error) {
    if (error.code === CODIGO_DUPLICADO) return res.status(400).json({ error: 'Ya existe un cupón con ese código.' });
    console.error('Error actualizando cupón:', error);
    res.status(500).json({ error: 'Error al actualizar el cupón' });
  }
});

router.delete('/:id', verifyToken, verifyAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID de cupón inválido' });
  try {
    const cupon = await prisma.cupon.findUnique({ where: { id } });
    if (!cupon) return res.status(404).json({ error: 'Cupón no encontrado' });
    // Los pedidos guardan una copia del código y del descuento: borrar no altera el historial de ventas
    await prisma.$transaction([
      prisma.cupon.delete({ where: { id } }),
      registrar(req.usuario.id, 'Eliminación de Cupón', `Cupón "${cupon.codigo}" eliminado.`)
    ]);
    res.json({ message: 'Cupón eliminado' });
  } catch (error) {
    console.error('Error eliminando cupón:', error);
    res.status(500).json({ error: 'Error al eliminar el cupón' });
  }
});

export default router;
