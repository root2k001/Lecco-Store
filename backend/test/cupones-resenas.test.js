/**
 * Tests de cupones de descuento y reseñas de productos.
 * Necesita TEST_DATABASE_URL local (la base se vacía en cada ejecución).
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const urlSegura = (() => {
  try {
    return ['localhost', '127.0.0.1', 'db', 'host.docker.internal'].includes(new URL(TEST_DATABASE_URL).hostname);
  } catch {
    return false;
  }
})();

const DIA = 24 * 60 * 60 * 1000;

describe('Cupones y reseñas', { skip: !urlSegura && 'define TEST_DATABASE_URL (PostgreSQL local de pruebas)' }, () => {
  let server, base, prisma, cookieAdmin, cookieCliente, cookieOtro, productoId, caroId;

  const pedir = async (metodo, ruta, { body, cookie } = {}) => {
    const res = await fetch(base + ruta, {
      method: metodo,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    return { status: res.status, data: await res.json().catch(() => null), headers: res.headers };
  };

  const login = async (email) => {
    const res = await pedir('POST', '/api/usuarios/login', { body: { email, password: 'Password123' } });
    assert.equal(res.status, 200);
    return res.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  };

  const comprar = (body, cookie) => pedir('POST', '/api/pedidos', { body: { items: [{ productoId, cantidad: 2 }], direccion: 'Av. Test 123', ciudad: 'Lima', telefono: '999000111', ...body }, cookie });

  before(async () => {
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    process.env.JWT_SECRET = 'secreto-solo-para-tests';
    process.env.NODE_ENV = 'test';
    process.env.RESEND_API_KEY = '';
    delete process.env.BREVO_API_KEY;

    const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    execSync('npx prisma migrate deploy', { cwd: backendDir, env: { ...process.env }, stdio: 'pipe' });

    prisma = (await import('../src/prisma.js')).default;
    const app = (await import('../src/app.js')).default;
    const bcrypt = (await import('bcrypt')).default;

    await prisma.$executeRawUnsafe(
      'TRUNCATE "Cupon","Resena","Campana","ItemPedido","Pedido","HistorialCambios","RefreshToken","PasswordResetToken","MensajeContacto","Producto","Usuario" RESTART IDENTITY CASCADE'
    );
    const hash = await bcrypt.hash('Password123', 10);
    await prisma.usuario.create({ data: { nombre: 'Admin', email: 'admin@test.local', password: hash, rol: 'admin' } });
    await prisma.usuario.create({ data: { nombre: 'Lucía Pérez', email: 'cliente@test.local', password: hash } });
    await prisma.usuario.create({ data: { nombre: 'Otro', email: 'otro@test.local', password: hash } });
    productoId = (await prisma.producto.create({ data: { nombre: 'Gafa Cupón', precio: '50.00', genero: 'unisex', stock: 100 } })).id;
    caroId = (await prisma.producto.create({ data: { nombre: 'Gafa Cara', precio: '300.00', genero: 'unisex', stock: 5 } })).id;

    server = app.listen(0);
    await new Promise(r => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
    cookieAdmin = await login('admin@test.local');
    cookieCliente = await login('cliente@test.local');
    cookieOtro = await login('otro@test.local');
  });

  after(async () => {
    if (server) await new Promise(r => server.close(r));
    if (prisma) await prisma.$disconnect();
  });

  describe('Cupones', () => {
    it('solo el admin gestiona cupones y el código se guarda en mayúsculas y único', async () => {
      const datos = { codigo: 'verano10', tipo: 'porcentaje', valor: 10 };
      assert.equal((await pedir('POST', '/api/cupones', { body: datos, cookie: cookieCliente })).status, 403);
      const r = await pedir('POST', '/api/cupones', { body: datos, cookie: cookieAdmin });
      assert.equal(r.status, 201);
      assert.equal(r.data.codigo, 'VERANO10');
      assert.equal((await pedir('POST', '/api/cupones', { body: datos, cookie: cookieAdmin })).status, 400);
      assert.equal((await pedir('POST', '/api/cupones', { body: { codigo: 'MUCHO', tipo: 'porcentaje', valor: 95 }, cookie: cookieAdmin })).status, 400);
      assert.equal(await prisma.historialCambios.count({ where: { accion: 'Creación de Cupón' } }), 1);
    });

    it('el pedido aplica el descuento calculado en el servidor y lo guarda', async () => {
      const r = await comprar({ cupon: 'verano10' });
      assert.equal(r.status, 201);
      // 2 x 50 = 100; 10 % = 10
      assert.equal(Number(r.data.pedido.total), 90);
      assert.equal(Number(r.data.pedido.descuento), 10);
      assert.equal(r.data.pedido.cuponCodigo, 'VERANO10');
    });

    it('vista previa: /validar devuelve el descuento o el motivo del rechazo', async () => {
      const ok = await pedir('POST', '/api/cupones/validar', { body: { codigo: 'VERANO10', subtotal: 200 } });
      assert.equal(ok.status, 200);
      assert.equal(ok.data.descuento, 20);
      const mal = await pedir('POST', '/api/cupones/validar', { body: { codigo: 'NOEXISTE', subtotal: 200 } });
      assert.equal(mal.status, 400);
      assert.match(mal.data.error, /no existe/);
    });

    it('respeta compra mínima, fechas, desactivación y tope de monto', async () => {
      const crear = (body) => pedir('POST', '/api/cupones', { body, cookie: cookieAdmin });
      await crear({ codigo: 'MINIMO', tipo: 'monto', valor: 20, minimoCompra: 500 });
      await crear({ codigo: 'FUTURO', tipo: 'monto', valor: 5, inicio: new Date(Date.now() + DIA).toISOString() });
      await crear({ codigo: 'CADUCADO', tipo: 'monto', valor: 5, fin: new Date(Date.now() - DIA).toISOString() });
      const apagado = (await crear({ codigo: 'APAGADO', tipo: 'monto', valor: 5 })).data;
      await pedir('PUT', `/api/cupones/${apagado.id}`, { body: { activo: false }, cookie: cookieAdmin });
      await crear({ codigo: 'ENORME', tipo: 'monto', valor: 999 });

      for (const [codigo, motivo] of [['MINIMO', /mínima/], ['FUTURO', /vigente/], ['CADUCADO', /caducado/], ['APAGADO', /activo/]]) {
        const r = await comprar({ cupon: codigo });
        assert.equal(r.status, 400, codigo);
        assert.match(r.data.error, motivo);
      }
      // Un monto mayor que la compra deja el pedido en S/ 1 (MP no cobra 0)
      const r = await comprar({ cupon: 'ENORME' });
      assert.equal(Number(r.data.pedido.total), 1);
      assert.equal(Number(r.data.pedido.descuento), 99);
    });

    it('exige un mínimo de productos (unidades) además del monto mínimo', async () => {
      const creado = await pedir('POST', '/api/cupones', { body: { codigo: 'TRESX', tipo: 'porcentaje', valor: 10, minimoProductos: 3 }, cookie: cookieAdmin });
      assert.equal(creado.status, 201);
      assert.equal(creado.data.minimoProductos, 3);

      // Vista previa del carrito: usa las unidades que envía
      const pocas = await pedir('POST', '/api/cupones/validar', { body: { codigo: 'TRESX', subtotal: 100, unidades: 2 } });
      assert.equal(pocas.status, 400);
      assert.match(pocas.data.error, /al menos 3 productos/);
      const justas = await pedir('POST', '/api/cupones/validar', { body: { codigo: 'TRESX', subtotal: 150, unidades: 3 } });
      assert.equal(justas.status, 200);
      assert.equal(justas.data.descuento, 15);

      // Pedido real: el servidor cuenta las unidades de los items, no se fía del cliente
      const dos = await comprar({ cupon: 'TRESX' }); // 2 unidades
      assert.equal(dos.status, 400);
      assert.match(dos.data.error, /al menos 3 productos/);
      const tres = await pedir('POST', '/api/pedidos', { body: { items: [{ productoId, cantidad: 3 }], cupon: 'TRESX', direccion: 'Av. Test 123', ciudad: 'Lima', telefono: '999000111' } });
      assert.equal(tres.status, 201);
      assert.equal(Number(tres.data.pedido.descuento), 15);
    });

    it('el límite de usos cuenta solo pedidos no cancelados', async () => {
      await pedir('POST', '/api/cupones', { body: { codigo: 'UNAVEZ', tipo: 'monto', valor: 5, usosMax: 1 }, cookie: cookieAdmin });
      const primero = await comprar({ cupon: 'UNAVEZ' });
      assert.equal(primero.status, 201);
      assert.equal((await comprar({ cupon: 'UNAVEZ' })).status, 400);
      // Cancelar el pedido libera el uso
      const cancelar = await pedir('PUT', `/api/pedidos/admin/estado/${primero.data.pedido.id}`, { body: { estado: 'cancelado' }, cookie: cookieAdmin });
      assert.equal(cancelar.status, 200);
      assert.equal((await comprar({ cupon: 'UNAVEZ' })).status, 201);

      const lista = (await pedir('GET', '/api/cupones', { cookie: cookieAdmin })).data;
      const unaVez = lista.find(c => c.codigo === 'UNAVEZ');
      assert.equal(unaVez.usos, 1);
      assert.equal(unaVez.descuentoTotal, 5);
    });

    it('Mercado Pago recibe una sola línea por el total con descuento', async () => {
      const { construirPreferencia } = await import('../src/services/mercadoPagoService.js');
      const pref = construirPreferencia(
        { id: 7, total: '90.00', descuento: '10.00', cuponCodigo: 'VERANO10' },
        [{ productoId: 1, nombre: 'Gafa', cantidad: 2, precioUnit: '50.00', imagen: 'https://res.cloudinary.com/x.jpg' }]
      );
      assert.equal(pref.items.length, 1);
      assert.equal(pref.items[0].unit_price, 90);
      assert.equal(pref.items[0].quantity, 1);
      assert.match(pref.items[0].description, /2 x Gafa.*VERANO10/);
      assert.equal(pref.items[0].picture_url, 'https://res.cloudinary.com/x.jpg');
    });
  });

  describe('Reseñas', () => {
    let pedidoCliente;

    before(async () => {
      const r = await pedir('POST', '/api/pedidos', { body: { items: [{ productoId: caroId, cantidad: 1 }], direccion: 'Av. Test 123', ciudad: 'Lima', telefono: '999000111' }, cookie: cookieCliente });
      pedidoCliente = r.data.pedido.id;
    });

    it('solo quien compró y recibió el producto puede opinar', async () => {
      const body = { calificacion: 5, comentario: 'Excelentes' };
      assert.equal((await pedir('POST', `/api/resenas/producto/${caroId}`, { body })).status, 401);
      // Pedido aún pendiente: no cuenta como compra verificada
      assert.equal((await pedir('POST', `/api/resenas/producto/${caroId}`, { body, cookie: cookieCliente })).status, 403);
      assert.equal((await pedir('POST', `/api/resenas/producto/${caroId}`, { body, cookie: cookieOtro })).status, 403);

      await prisma.pedido.update({ where: { id: pedidoCliente }, data: { estado: 'entregado' } });
      assert.equal((await pedir('POST', `/api/resenas/producto/${caroId}`, { body: { calificacion: 6 }, cookie: cookieCliente })).status, 400);
      const r = await pedir('POST', `/api/resenas/producto/${caroId}`, { body, cookie: cookieCliente });
      assert.equal(r.status, 201);
      assert.equal(r.data.resena.aprobada, false);
    });

    it('no se publica hasta que el admin la aprueba; luego muestra solo el nombre de pila', async () => {
      assert.deepEqual((await pedir('GET', `/api/resenas/producto/${caroId}`)).data, { total: 0, promedio: null, resenas: [] });

      const pendientes = (await pedir('GET', '/api/resenas?estado=pendiente', { cookie: cookieAdmin })).data;
      assert.equal(pendientes.length, 1);
      assert.equal((await pedir('GET', '/api/resenas', { cookie: cookieCliente })).status, 403);
      assert.equal((await pedir('PATCH', `/api/resenas/${pendientes[0].id}`, { body: { aprobada: true }, cookie: cookieAdmin })).status, 200);

      const publico = (await pedir('GET', `/api/resenas/producto/${caroId}`)).data;
      assert.equal(publico.total, 1);
      assert.equal(publico.promedio, 5);
      assert.equal(publico.resenas[0].autor, 'Lucía');
      assert.equal(publico.resenas[0].usuario, undefined);
    });

    it('editar la reseña la devuelve a moderación (una por cliente y producto)', async () => {
      const r = await pedir('POST', `/api/resenas/producto/${caroId}`, { body: { calificacion: 3 }, cookie: cookieCliente });
      assert.equal(r.status, 201);
      assert.equal(await prisma.resena.count({ where: { productoId: caroId } }), 1);
      assert.equal((await pedir('GET', `/api/resenas/producto/${caroId}`)).data.total, 0);
      const id = (await prisma.resena.findFirst({ where: { productoId: caroId } })).id;
      assert.equal((await pedir('DELETE', `/api/resenas/${id}`, { cookie: cookieAdmin })).status, 200);
      assert.equal((await pedir('DELETE', `/api/resenas/${id}`, { cookie: cookieAdmin })).status, 404);
    });
  });
});
