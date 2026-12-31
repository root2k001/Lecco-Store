import { Router } from 'express';
import prisma from '../prisma.js';
import { verifyToken, verifyAdmin } from '../middlewares/authMiddleware.js';
import { crearProductoSchema, actualizarProductoSchema } from '../validators/productos.js';
import { parseId } from '../validators/params.js';
import { filtroCampanaVigente } from './campanas.js';

const router = Router();

// Obtener colores únicos disponibles en la BD (para los botones de filtro)
router.get('/colores', async (req, res) => {
  try {
    const productosConColor = await prisma.producto.findMany({
      where: {
        color: { not: null },
      },
      select: { color: true },
      distinct: ['color'],
    });

    const coloresUnicos = [
      ...new Set(
        productosConColor
          .map((p) => p.color?.trim())
          .filter(Boolean)
      ),
    ];

    res.json(coloresUnicos);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener los colores' });
  }
});

// Obtener todos los productos con paginación, filtros y ordenamiento (Público)
router.get('/', async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 16)); // 16 por defecto
  const skip = (page - 1) * limit;

  const where = {};

  // Filtro opcional ?coleccion=true o ?coleccion=false
  if (req.query.coleccion === 'true') {
    where.coleccion = true;
  } else if (req.query.coleccion === 'false') {
    where.coleccion = false;
  }

  // Filtro opcional ?sale=true o ?sale=false
  if (req.query.sale === 'true') {
    where.sale = true;
  } else if (req.query.sale === 'false') {
    where.sale = false;
  }

  // Filtro opcional ?nuevosingresos=true o ?nuevosingresos=false
  if (req.query.nuevosingresos === 'true') {
    where.nuevosingresos = true;
  } else if (req.query.nuevosingresos === 'false') {
    where.nuevosingresos = false;
  }

  // Filtro opcional ?campana=verano-2027 (solo campañas activas y vigentes)
  if (typeof req.query.campana === 'string' && req.query.campana.trim() !== '') {
    where.campanas = { some: { slug: req.query.campana.trim().toLowerCase(), ...filtroCampanaVigente() } };
  }

  // Filtro por color desde la base de datos (insensible a mayúsculas/minúsculas)
  // Con ?color=a&color=b llega un array: sin esta comprobación la ruta fallaba sin responder
  if (typeof req.query.color === 'string' && req.query.color.trim() !== '') {
    where.color = {
      equals: req.query.color.trim(),
      mode: 'insensitive',
    };
  }

  // Búsqueda opcional ?q=texto en nombre, descripción y color (mín. 2 caracteres)
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
  if (q.length >= 2) {
    where.OR = ['nombre', 'descripcion', 'color'].map((campo) => ({ [campo]: { contains: q, mode: 'insensitive' } }));
  }

  // Ordenamiento desde la base de datos
  let orderBy = { creadoEn: 'desc' }; // 'relevante' por defecto
  if (req.query.orden === 'menor_mayor') {
    orderBy = { precio: 'asc' };
  } else if (req.query.orden === 'mayor_menor') {
    orderBy = { precio: 'desc' };
  }

  try {
    const [productos, total] = await Promise.all([
      prisma.producto.findMany({
        where,
        skip,
        take: limit,
        orderBy,
      }),
      prisma.producto.count({ where }),
    ]);

    res.json({
      productos,
      total,
      page,
      totalPages: Math.ceil(total / limit),
      limit,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener los productos' });
  }
});

// Obtener un producto por ID (Público)
router.get('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'ID de producto inválido' });
  }
  try {
    const producto = await prisma.producto.findUnique({
      where: { id: id }
    });
    if (!producto) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    res.json(producto);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener el producto' });
  }
});

// --- RUTAS PROTEGIDAS (ADMIN) ---

// Crear un producto
router.post('/', verifyToken, verifyAdmin, async (req, res) => {
  const validacion = crearProductoSchema.safeParse(req.body);
  if (!validacion.success) {
    return res.status(400).json({ error: validacion.error.issues[0]?.message || 'Datos de actualización inválidos' });
  }


  // se añade en la constante  coleccion y sale 
  const { nombre, precio, imagen, genero, color, stock, descripcion, imagenesAdicionales, videos, coleccion, sale, nuevosingresos } = validacion.data;
  try {
    const nuevoProducto = await prisma.producto.create({
      data: {
        nombre,
        precio,
        imagen,
        genero,
        color: color || null,
        stock,
        descripcion,
        imagenesAdicionales: imagenesAdicionales || [],
        videos: videos || [],

        // se agrega al objeto que se guarda en la BD
        coleccion: coleccion ?? false,
        sale: sale ?? false,
        nuevosingresos: nuevosingresos ?? false,

      }
    });
    res.status(201).json(nuevoProducto);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al crear el producto' });
  }
});

// Actualizar un producto (ej. para cambiar el stock o precio)
router.put('/:id', verifyToken, verifyAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'ID de producto inválido' });
  }

  // Whitelist: solo estos campos pueden ser modificados
  const validacion = actualizarProductoSchema.safeParse(req.body);
  if (!validacion.success) {
    return res.status(400).json({ error: validacion.error.issues[0]?.message || 'Datos de actualización inválidos' });
  }
  const { nombre, precio, imagen, genero, color, stock, stockEsperado, descripcion, imagenesAdicionales, videos, coleccion, sale, nuevosingresos } = validacion.data;
  const data = {};
  if (nombre !== undefined) data.nombre = nombre;
  if (precio !== undefined) data.precio = precio;
  if (imagen !== undefined) data.imagen = imagen;
  if (genero !== undefined) data.genero = genero;
  if (color !== undefined) data.color = color || null;
  if (stock !== undefined) data.stock = stock;
  if (descripcion !== undefined) data.descripcion = descripcion;
  if (imagenesAdicionales !== undefined) data.imagenesAdicionales = imagenesAdicionales;
  if (videos !== undefined) data.videos = videos;

  // se incluye si vienen definidos en la peticion 
  if (coleccion !== undefined) data.coleccion = coleccion;
  if (sale !== undefined) data.sale = sale;
  if (nuevosingresos !== undefined) data.nuevosingresos = nuevosingresos;
  try {
    const productoPrevio = await prisma.producto.findUnique({
      where: { id: id }
    });

    if (!productoPrevio) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    // Cambio y registro en el historial juntos: o se guardan ambos o ninguno
    const productoActualizado = await prisma.$transaction(async (tx) => {
      let actualizado;
      // El panel nuevo envía el stock que había al abrir el formulario. Si alguien
      // lo cambió (una venta), no se pisa: 409 para que el admin recargue.
      // Sin stockEsperado se mantiene el comportamiento anterior (pestañas viejas).
      if (data.stock !== undefined && stockEsperado !== undefined) {
        const { count } = await tx.producto.updateMany({
          where: { id, stock: stockEsperado },
          data
        });
        if (count === 0) {
          const sigue = await tx.producto.findUnique({ where: { id }, select: { id: true } });
          const error = new Error(sigue
            ? 'CONFLICTO:El stock cambió mientras editabas. Recarga el producto e inténtalo de nuevo.'
            : 'NO_ENCONTRADO');
          throw error;
        }
        actualizado = await tx.producto.findUnique({ where: { id } });
      } else {
        actualizado = await tx.producto.update({ where: { id }, data });
      }
      const cambioStock = data.stock !== undefined && data.stock !== productoPrevio.stock;
      await tx.historialCambios.create({
        data: {
          adminId: req.usuario.id,
          accion: cambioStock ? 'Actualización de Stock' : 'Actualización de Producto',
          detalle: cambioStock
            ? `Producto "${actualizado.nombre}" (ID #${id}): stock modificado de ${productoPrevio.stock} a ${actualizado.stock}.`
            : `Producto "${actualizado.nombre}" (ID #${id}) actualizado.`
        }
      });
      return actualizado;
    });

    res.json(productoActualizado);
  } catch (error) {
    if (error.message === 'NO_ENCONTRADO') {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    if (error.message?.startsWith('CONFLICTO:')) {
      return res.status(409).json({ error: error.message.replace('CONFLICTO:', '') });
    }
    console.error(error);
    res.status(500).json({ error: 'Error al actualizar el producto' });
  }
});

// Eliminar un producto
router.delete('/:id', verifyToken, verifyAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'ID de producto inválido' });
  }
  try {
    const producto = await prisma.producto.findUnique({ where: { id: id } });
    if (!producto) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    await prisma.$transaction([
      prisma.producto.delete({ where: { id } }),
      prisma.historialCambios.create({
        data: {
          adminId: req.usuario.id,
          accion: 'Eliminación de Producto',
          detalle: `Producto "${producto.nombre}" (ID #${id}) eliminado del inventario.`
        }
      })
    ]);

    res.json({ message: 'Producto eliminado exitosamente' });
  } catch (error) {
    console.error(error);
    if (error.code === 'P2003') {
      return res.status(400).json({ error: 'No se puede eliminar este producto porque ya pertenece a un pedido registrado en el historial de ventas. Te recomendamos cambiar su stock a 0 en su lugar.' });
    }
    res.status(500).json({ error: 'Error al eliminar el producto' });
  }
});

export default router;
