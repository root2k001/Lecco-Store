import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import prisma from '../prisma.js';
import { verifyToken, verifyAdmin } from '../middlewares/authMiddleware.js';
import { parseId } from '../validators/params.js';

const router = Router();

// Una reseña solo puede escribirla quien compró el producto y ya lo recibió (o está en camino)
const ESTADOS_COMPRA_VERIFICADA = ['enviado', 'entregado'];
const MAX_PUBLICAS = 50;

const resenaSchema = z.object({
  calificacion: z.coerce.number().int().min(1, 'La calificación va de 1 a 5.').max(5, 'La calificación va de 1 a 5.'),
  comentario: z.string().trim().max(1000, 'El comentario es demasiado largo (máx. 1000 caracteres).').optional().nullable().or(z.literal(''))
});

const moderarSchema = z.object({ aprobada: z.boolean({ message: 'Indica si la reseña se aprueba.' }) });

const escribirLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: { error: 'Demasiadas reseñas en poco tiempo. Intenta más tarde.' }
});

// Solo el nombre de pila del autor (no se publica el apellido ni el correo)
const nombrePublico = (nombre) => String(nombre || 'Cliente').trim().split(/\s+/)[0];

/** Resumen público de reseñas aprobadas de un producto (también lo usa la ficha para el JSON-LD). */
export const resumenResenas = async (productoId) => {
  const [agregado, resenas] = await Promise.all([
    prisma.resena.aggregate({ where: { productoId, aprobada: true }, _avg: { calificacion: true }, _count: { _all: true } }),
    prisma.resena.findMany({
      where: { productoId, aprobada: true },
      orderBy: { creadoEn: 'desc' },
      take: MAX_PUBLICAS,
      select: { id: true, calificacion: true, comentario: true, creadoEn: true, usuario: { select: { nombre: true } } }
    })
  ]);
  return {
    total: agregado._count._all,
    promedio: agregado._avg.calificacion ? Math.round(agregado._avg.calificacion * 10) / 10 : null,
    resenas: resenas.map(({ usuario, ...r }) => ({ ...r, autor: nombrePublico(usuario?.nombre) }))
  };
};

// GET /api/resenas/producto/:id — reseñas aprobadas (público)
router.get('/producto/:id', async (req, res) => {
  const productoId = parseId(req.params.id);
  if (!productoId) return res.status(400).json({ error: 'ID de producto inválido' });
  try {
    res.json(await resumenResenas(productoId));
  } catch (error) {
    console.error('Error obteniendo reseñas:', error);
    res.status(500).json({ error: 'Error al obtener las reseñas' });
  }
});

// POST /api/resenas/producto/:id — crea o edita la reseña del cliente (vuelve a moderación)
router.post('/producto/:id', escribirLimiter, verifyToken, async (req, res) => {
  const productoId = parseId(req.params.id);
  if (!productoId) return res.status(400).json({ error: 'ID de producto inválido' });
  const validacion = resenaSchema.safeParse(req.body);
  if (!validacion.success) return res.status(400).json({ error: validacion.error.issues[0]?.message || 'Datos inválidos' });

  try {
    const compra = await prisma.itemPedido.findFirst({
      where: { productoId, pedido: { usuarioId: req.usuario.id, estado: { in: ESTADOS_COMPRA_VERIFICADA } } },
      select: { id: true }
    });
    if (!compra) {
      return res.status(403).json({ error: 'Solo puedes opinar sobre productos que compraste y ya fueron enviados.' });
    }
    const datos = { calificacion: validacion.data.calificacion, comentario: validacion.data.comentario || null, aprobada: false };
    const resena = await prisma.resena.upsert({
      where: { usuarioId_productoId: { usuarioId: req.usuario.id, productoId } },
      create: { ...datos, productoId, usuarioId: req.usuario.id },
      update: datos
    });
    res.status(201).json({ message: 'Gracias por tu opinión. Se publicará cuando la revisemos.', resena });
  } catch (error) {
    console.error('Error guardando reseña:', error);
    res.status(500).json({ error: 'No se pudo guardar la reseña' });
  }
});

// --- Moderación (admin) ---

// GET /api/resenas?estado=pendiente|aprobada
router.get('/', verifyToken, verifyAdmin, async (req, res) => {
  const where = req.query.estado === 'aprobada' ? { aprobada: true } : req.query.estado === 'pendiente' ? { aprobada: false } : {};
  try {
    const resenas = await prisma.resena.findMany({
      where,
      orderBy: { creadoEn: 'desc' },
      take: 200,
      include: { producto: { select: { id: true, nombre: true } }, usuario: { select: { nombre: true, email: true } } }
    });
    res.json(resenas);
  } catch (error) {
    console.error('Error listando reseñas:', error);
    res.status(500).json({ error: 'Error al obtener las reseñas' });
  }
});

router.patch('/:id', verifyToken, verifyAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID de reseña inválido' });
  const validacion = moderarSchema.safeParse(req.body);
  if (!validacion.success) return res.status(400).json({ error: validacion.error.issues[0]?.message || 'Datos inválidos' });
  try {
    const { count } = await prisma.resena.updateMany({ where: { id }, data: { aprobada: validacion.data.aprobada } });
    if (count === 0) return res.status(404).json({ error: 'Reseña no encontrada' });
    res.json({ message: validacion.data.aprobada ? 'Reseña publicada' : 'Reseña ocultada' });
  } catch (error) {
    console.error('Error moderando reseña:', error);
    res.status(500).json({ error: 'Error al moderar la reseña' });
  }
});

router.delete('/:id', verifyToken, verifyAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID de reseña inválido' });
  try {
    const { count } = await prisma.resena.deleteMany({ where: { id } });
    if (count === 0) return res.status(404).json({ error: 'Reseña no encontrada' });
    res.json({ message: 'Reseña eliminada' });
  } catch (error) {
    console.error('Error eliminando reseña:', error);
    res.status(500).json({ error: 'Error al eliminar la reseña' });
  }
});

export default router;
