import { Router } from 'express';
import prisma from '../prisma.js';
import { verifyToken, verifyAdmin } from '../middlewares/authMiddleware.js';

const router = Router();

// Perú no tiene horario de verano: siempre UTC-5
const OFFSET_LIMA_MS = -5 * 60 * 60 * 1000;

// Pedidos que cuentan como venta: Mercado Pago pasa a "procesando" al aprobar el pago y en
// WhatsApp lo hace el admin al confirmarlo. Los pendientes aún no están pagados.
const ESTADOS_CONFIRMADOS = ['procesando', 'enviado', 'entregado'];

// La mayoría de modelos tiene ~4 unidades: con ≤ 2 la alerta señala lo que hay que reponer
const UMBRAL_STOCK_BAJO = 2;

/**
 * Medianoche de hoy en Lima, como instante UTC. El servidor (Render) corre en UTC: con
 * setHours(0) "hoy" empezaba a las 19:00 de Lima del día anterior.
 */
export const inicioDelDiaLima = (ahora = new Date()) => {
  const lima = new Date(ahora.getTime() + OFFSET_LIMA_MS);
  return new Date(Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate()) - OFFSET_LIMA_MS);
};

// GET /api/stats — Métricas agregadas para el dashboard admin
router.get('/', verifyToken, verifyAdmin, async (req, res) => {
  try {
    const hoy = inicioDelDiaLima();

    // Ejecutar todas las consultas en paralelo
    const [
      pedidosAgrupados,
      ingresos,
      pedidosHoy,
      productosTotal,
      productosBajoStock,
      clientesTotal,
      mensajesTotal,
      ventasCampanas
    ] = await Promise.all([
      // Conteo de pedidos por estado (agregado en la BD, sin traer todas las filas)
      prisma.pedido.groupBy({
        by: ['estado'],
        _count: { _all: true }
      }),
      // Ingresos: solo pedidos confirmados (ni pendientes de pago ni cancelados)
      prisma.pedido.aggregate({
        _sum: { total: true },
        where: { estado: { in: ESTADOS_CONFIRMADOS } }
      }),
      // Pedidos creados hoy
      prisma.pedido.count({
        where: { creadoEn: { gte: hoy } }
      }),
      // Total de productos
      prisma.producto.count(),
      // Productos por reponer, los más urgentes (agotados) primero
      prisma.producto.findMany({
        where: { stock: { lte: UMBRAL_STOCK_BAJO } },
        select: { id: true, nombre: true, stock: true },
        orderBy: [{ stock: 'asc' }, { nombre: 'asc' }]
      }),
      // Total de clientes (rol = 'cliente')
      prisma.usuario.count({
        where: { rol: 'cliente' }
      }),
      // Total de mensajes de contacto
      prisma.mensajeContacto.count(),
      // Ventas confirmadas atribuidas a cada campaña (UTM)
      prisma.pedido.groupBy({
        by: ['origenCampana'],
        where: { origenCampana: { not: null }, estado: { in: ESTADOS_CONFIRMADOS } },
        _count: { _all: true },
        _sum: { total: true }
      })
    ]);

    // Ingresos confirmados (pendientes y cancelados no suman)
    const ingresosTotales = Number(ingresos._sum.total ?? 0);

    // Contar pedidos por estado
    const pedidosPorEstado = {
      pendiente: 0,
      procesando: 0,
      enviado: 0,
      entregado: 0,
      vencido: 0,
      cancelado: 0
    };
    let totalPedidos = 0;
    pedidosAgrupados.forEach(g => {
      totalPedidos += g._count._all;
      if (pedidosPorEstado[g.estado] !== undefined) {
        pedidosPorEstado[g.estado] = g._count._all;
      }
    });

    res.json({
      ingresosTotales,
      totalPedidos,
      pedidosHoy,
      pedidosPorEstado,
      totalProductos: productosTotal,
      productosBajoStock,
      totalClientes: clientesTotal,
      totalMensajes: mensajesTotal,
      ventasPorCampana: ventasCampanas
        .map(v => ({ campana: v.origenCampana, pedidos: v._count._all, ingresos: Number(v._sum.total ?? 0) }))
        .sort((a, b) => b.ingresos - a.ingresos)
    });
  } catch (error) {
    console.error('Error al obtener estadísticas:', error);
    res.status(500).json({ error: 'Error al obtener las estadísticas del dashboard' });
  }
});

export default router;
