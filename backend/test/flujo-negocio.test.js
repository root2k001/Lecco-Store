/**
 * Test de integración del flujo de negocio de Lecco Store:
 * catálogo → pedido (invitado y cliente) → stock → gestión admin → métricas.
 *
 * Usa una base PostgreSQL de PRUEBAS que se vacía en cada ejecución.
 * Por seguridad solo se ejecuta si TEST_DATABASE_URL apunta a un host local.
 *
 * Cómo ejecutarlo (desde /backend):
 *   docker compose up -d db
 *   docker exec lecco-postgres psql -U postgres -c "CREATE DATABASE lecco_test;"
 *   TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/lecco_test" pnpm test
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const HOSTS_PERMITIDOS = ['localhost', '127.0.0.1', 'db', 'host.docker.internal'];

const urlSegura = (() => {
  if (!TEST_DATABASE_URL) return false;
  try {
    return HOSTS_PERMITIDOS.includes(new URL(TEST_DATABASE_URL).hostname);
  } catch {
    return false;
  }
})();

if (!urlSegura) {
  console.warn('[test] Omitido: define TEST_DATABASE_URL con una base PostgreSQL LOCAL de pruebas (se vacía en cada ejecución).');
}

describe('Flujo de negocio Lecco Store', { skip: !urlSegura }, () => {
  let server;
  let base;
  let prisma;
  let cookieAdmin;
  let cookieCliente;
  const ids = {};

  // ── Helpers HTTP ──────────────────────────────────────────────────────────
  const pedir = async (metodo, ruta, { body, cookie } = {}) => {
    const res = await fetch(base + ruta, {
      method: metodo,
      headers: {
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data, headers: res.headers };
  };

  const login = async (email, password) => {
    const res = await pedir('POST', '/api/usuarios/login', { body: { email, password } });
    assert.equal(res.status, 200, `login de ${email} falló: ${JSON.stringify(res.data)}`);
    return res.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  };

  const stockDe = async (id) => (await prisma.producto.findUnique({ where: { id } })).stock;

  const crearPedido = (items, cookie) =>
    pedir('POST', '/api/pedidos', { body: { items, direccion: 'Av. Test 123', ciudad: 'Lima', telefono: '999000111' }, cookie });

  // ── Preparación ───────────────────────────────────────────────────────────
  before(async () => {
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    process.env.JWT_SECRET = 'secreto-solo-para-tests';
    process.env.NODE_ENV = 'test';
    process.env.RESEND_API_KEY = ''; // nunca enviar emails reales

    const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    execSync('npx prisma migrate deploy', {
      cwd: backendDir,
      env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
      stdio: 'pipe'
    });

    // Importar después de fijar DATABASE_URL (PrismaClient lo lee al crearse)
    prisma = (await import('../src/prisma.js')).default;
    const app = (await import('../src/app.js')).default;
    const bcrypt = (await import('bcrypt')).default;

    await prisma.$executeRawUnsafe(
      'TRUNCATE "Campana","ItemPedido","Pedido","HistorialCambios","RefreshToken","PasswordResetToken","MensajeContacto","Producto","Usuario" RESTART IDENTITY CASCADE'
    );

    const hash = await bcrypt.hash('Password123', 10);
    await prisma.usuario.create({ data: { nombre: 'Admin', email: 'admin@test.local', password: hash, rol: 'admin' } });
    await prisma.usuario.create({ data: { nombre: 'Cliente', email: 'cliente@test.local', password: hash } });

    const crear = (data) => prisma.producto.create({ data: { genero: 'unisex', ...data } });
    ids.oferta = (await crear({ nombre: 'Gafa Oferta', precio: '19.99', stock: 10, sale: true, color: 'Negro' })).id;
    ids.coleccion = (await crear({ nombre: 'Gafa Colección', precio: '150.00', stock: 5, coleccion: true })).id;
    ids.ultima = (await crear({ nombre: 'Gafa Última Unidad', precio: '80.00', stock: 1 })).id;
    ids.agotada = (await crear({ nombre: 'Gafa Agotada', precio: '60.00', stock: 0 })).id;

    server = app.listen(0);
    await new Promise(r => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;

    cookieAdmin = await login('admin@test.local', 'Password123');
    cookieCliente = await login('cliente@test.local', 'Password123');
  });

  after(async () => {
    if (server) await new Promise(r => server.close(r));
    if (prisma) await prisma.$disconnect();
  });

  // ── 1. Catálogo ───────────────────────────────────────────────────────────
  describe('Catálogo', () => {
    it('/Sale: ?sale=true devuelve solo productos en oferta, con paginación', async () => {
      const { status, data } = await pedir('GET', '/api/productos?sale=true');
      assert.equal(status, 200);
      assert.equal(data.total, 1);
      assert.equal(data.productos[0].id, ids.oferta);
      assert.equal(data.page, 1);
      assert.equal(data.totalPages, 1);
    });

    it('/Coleccion: ?coleccion=true filtra la colección', async () => {
      const { data } = await pedir('GET', '/api/productos?coleccion=true');
      assert.deepEqual(data.productos.map(p => p.id), [ids.coleccion]);
    });

    it('?q= busca en nombre y color sin distinguir mayúsculas; menos de 2 letras no filtra', async () => {
      const nombres = async (q) => (await pedir('GET', `/api/productos?q=${encodeURIComponent(q)}`)).data.productos.map(p => p.nombre);
      assert.deepEqual(await nombres('oferta'), ['Gafa Oferta']);
      assert.deepEqual(await nombres('NEGRO'), ['Gafa Oferta']);
      assert.deepEqual(await nombres('no-existe-xyz'), []);
      assert.equal((await nombres('g')).length, 4);
    });

    it('parámetros repetidos o negativos no dejan la petición sin respuesta', async () => {
      const repetido = await pedir('GET', '/api/productos?color=a&color=b');
      assert.equal(repetido.status, 200);
      assert.equal(repetido.data.total, 4);
      const negativo = await pedir('GET', '/api/productos?limit=-5');
      assert.equal(negativo.status, 200);
      assert.equal(negativo.data.limit, 1);
    });

    it('ordena por precio de menor a mayor', async () => {
      const { data } = await pedir('GET', '/api/productos?orden=menor_mayor');
      const precios = data.productos.map(p => Number(p.precio));
      assert.deepEqual(precios, [...precios].sort((a, b) => a - b));
    });

    it('un :id no numérico responde 400 y uno inexistente 404', async () => {
      assert.equal((await pedir('GET', '/api/productos/abc')).status, 400);
      assert.equal((await pedir('GET', '/api/productos/99999')).status, 404);
    });
  });

  // ── 2. Pedidos ────────────────────────────────────────────────────────────
  describe('Pedidos', () => {
    it('un invitado compra: el total sale de la BD (no del cliente) y se descuenta el stock', async () => {
      const res = await pedir('POST', '/api/pedidos', {
        body: {
          total: 1, // valores manipulados desde el frontend: deben ignorarse
          items: [{ productoId: ids.oferta, cantidad: 3, precio: 0.01 }],
          direccion: 'Av. Test 123', ciudad: 'Lima', telefono: '999000111'
        }
      });
      assert.equal(res.status, 201);
      const pedido = res.data.pedido;
      assert.equal(pedido.usuarioId, null);
      assert.equal(pedido.estado, 'pendiente');
      assert.equal(pedido.total, '59.97'); // 19.99 × 3 exacto (Decimal, sin errores de coma flotante)
      assert.equal(pedido.items[0].precioUnit, '19.99');
      assert.equal(pedido.items[0].color, 'Negro'); // copia del color al comprar
      assert.equal(await stockDe(ids.oferta), 7);
      ids.pedidoInvitado = pedido.id;
    });

    it('rechaza (400) un pedido con stock insuficiente y no toca el stock', async () => {
      const res = await crearPedido([{ productoId: ids.agotada, cantidad: 1 }]);
      assert.equal(res.status, 400);
      assert.match(res.data.error, /Stock insuficiente/);
      assert.equal(await stockDe(ids.agotada), 0);
    });

    it('limita las unidades por producto y por pedido (400) sin tocar el stock', async () => {
      const antes = await stockDe(ids.oferta);
      const porProducto = await crearPedido([{ productoId: ids.oferta, cantidad: 11 }]);
      assert.equal(porProducto.status, 400);
      assert.match(porProducto.data.error, /Máximo 10 unidades/);
      const repartido = await crearPedido([
        { productoId: ids.oferta, cantidad: 10 },
        { productoId: ids.coleccion, cantidad: 10 },
        { productoId: ids.ultima, cantidad: 1 }
      ]);
      assert.equal(repartido.status, 400);
      assert.match(repartido.data.error, /Máximo 20 unidades/);
      assert.equal(await stockDe(ids.oferta), antes);
    });

    it('rechaza (400) un producto inexistente', async () => {
      const res = await crearPedido([{ productoId: 99999, cantidad: 1 }]);
      assert.equal(res.status, 400);
    });

    it('si falla un ítem, no se descuenta el stock de ningún otro (transacción)', async () => {
      const antes = await stockDe(ids.coleccion);
      const res = await crearPedido([
        { productoId: ids.coleccion, cantidad: 1 },
        { productoId: ids.agotada, cantidad: 1 }
      ]);
      assert.equal(res.status, 400);
      assert.equal(await stockDe(ids.coleccion), antes);
    });

    it('con 5 compras simultáneas de la última unidad, solo una se confirma', async () => {
      const resultados = await Promise.all(
        Array.from({ length: 5 }, () => crearPedido([{ productoId: ids.ultima, cantidad: 1 }]))
      );
      const exitosos = resultados.filter(r => r.status === 201);
      assert.equal(exitosos.length, 1);
      assert.equal(resultados.filter(r => r.status === 400).length, 4);
      assert.equal(await stockDe(ids.ultima), 0);
      ids.pedidoUltima = exitosos[0].data.pedido.id;
    });

    it('un cliente logueado compra y ve el pedido en /mis-pedidos', async () => {
      const res = await crearPedido([{ productoId: ids.coleccion, cantidad: 2 }], cookieCliente);
      assert.equal(res.status, 201);
      assert.ok(res.data.pedido.usuarioId);
      ids.pedidoCliente = res.data.pedido.id;

      const mis = await pedir('GET', '/api/pedidos/mis-pedidos', { cookie: cookieCliente });
      assert.equal(mis.status, 200);
      assert.deepEqual(mis.data.map(p => p.id), [ids.pedidoCliente]);
      assert.equal(mis.data[0].items[0].producto.nombre, 'Gafa Colección');
    });

    it('/mis-pedidos exige sesión', async () => {
      assert.equal((await pedir('GET', '/api/pedidos/mis-pedidos')).status, 401);
    });
  });

  // ── 3. Gestión del administrador ──────────────────────────────────────────
  describe('Administración de pedidos', () => {
    it('un cliente no puede ver ni modificar pedidos de la tienda (403)', async () => {
      assert.equal((await pedir('GET', '/api/pedidos/admin/todos', { cookie: cookieCliente })).status, 403);
      const res = await pedir('PUT', `/api/pedidos/admin/estado/${ids.pedidoInvitado}`, {
        body: { estado: 'enviado' }, cookie: cookieCliente
      });
      assert.equal(res.status, 403);
    });

    it('el admin ve todos los pedidos', async () => {
      const { status, data } = await pedir('GET', '/api/pedidos/admin/todos', { cookie: cookieAdmin });
      assert.equal(status, 200);
      assert.equal(data.length, 3);
    });

    it('valida estado e :id del pedido (400)', async () => {
      const malo = await pedir('PUT', `/api/pedidos/admin/estado/${ids.pedidoInvitado}`, {
        body: { estado: 'perdido' }, cookie: cookieAdmin
      });
      assert.equal(malo.status, 400);
      const idMalo = await pedir('PUT', '/api/pedidos/admin/estado/abc', {
        body: { estado: 'enviado' }, cookie: cookieAdmin
      });
      assert.equal(idMalo.status, 400);
    });

    it('avanza el estado y lo registra en el historial', async () => {
      const res = await pedir('PUT', `/api/pedidos/admin/estado/${ids.pedidoCliente}`, {
        body: { estado: 'enviado' }, cookie: cookieAdmin
      });
      assert.equal(res.status, 200);
      assert.equal(res.data.estado, 'enviado');

      const hist = await pedir('GET', '/api/historial', { cookie: cookieAdmin });
      assert.ok(hist.data.some(h => h.accion === 'Cambio de Estado de Pedido' && h.detalle.includes(`#${ids.pedidoCliente}`)));
    });

    it('cancelar devuelve el stock y registra el motivo', async () => {
      const res = await pedir('PUT', `/api/pedidos/admin/estado/${ids.pedidoInvitado}`, {
        body: { estado: 'cancelado', motivo: 'Cliente desistió' }, cookie: cookieAdmin
      });
      assert.equal(res.status, 200);
      assert.equal(await stockDe(ids.oferta), 10);

      const hist = await pedir('GET', '/api/historial', { cookie: cookieAdmin });
      assert.ok(hist.data.some(h => h.accion === 'Cancelación de Pedido' && h.detalle.includes('Cliente desistió')));
    });

    it('reactivar un cancelado vuelve a descontar el stock', async () => {
      const res = await pedir('PUT', `/api/pedidos/admin/estado/${ids.pedidoInvitado}`, {
        body: { estado: 'pendiente' }, cookie: cookieAdmin
      });
      assert.equal(res.status, 200);
      assert.equal(await stockDe(ids.oferta), 7);
    });

    it('no se puede reactivar un pedido si su stock ya se vendió (sin stock negativo)', async () => {
      // Cancelar libera la última unidad...
      await pedir('PUT', `/api/pedidos/admin/estado/${ids.pedidoUltima}`, {
        body: { estado: 'cancelado' }, cookie: cookieAdmin
      });
      assert.equal(await stockDe(ids.ultima), 1);
      // ...otro cliente la compra...
      assert.equal((await crearPedido([{ productoId: ids.ultima, cantidad: 1 }])).status, 201);
      // ...y reactivar el pedido original debe fallar sin dejar stock negativo
      const res = await pedir('PUT', `/api/pedidos/admin/estado/${ids.pedidoUltima}`, {
        body: { estado: 'pendiente' }, cookie: cookieAdmin
      });
      assert.equal(res.status, 400);
      assert.equal(await stockDe(ids.ultima), 0);
      const pedido = await prisma.pedido.findUnique({ where: { id: ids.pedidoUltima } });
      assert.equal(pedido.estado, 'cancelado');
    });
  });

  // ── 4. Métricas ───────────────────────────────────────────────────────────
  describe('Métricas del dashboard', () => {
    it('los ingresos cuentan solo pedidos confirmados y el conteo por estado cuadra', async () => {
      const { status, data } = await pedir('GET', '/api/stats', { cookie: cookieAdmin });
      assert.equal(status, 200);
      // Confirmado (suma): cliente 300.00 (enviado)
      // Pendientes, aún sin pagar (no suman): invitado 59.97 + última unidad 80.00
      // Cancelado (no suma): pedidoUltima 80.00
      assert.equal(data.ingresosTotales, 300);
      assert.equal(data.totalPedidos, 4);
      assert.deepEqual(data.pedidosPorEstado, { pendiente: 2, procesando: 0, enviado: 1, entregado: 0, vencido: 0, cancelado: 1 });
      assert.equal(data.totalClientes, 1);
      assert.ok(data.productosBajoStock.some(p => p.id === ids.agotada));
      // Umbral de 2 unidades: con stock 3 (colección) no es una alerta; los más urgentes primero
      assert.ok(data.productosBajoStock.every(p => p.stock <= 2));
      assert.ok(!data.productosBajoStock.some(p => p.id === ids.coleccion));
      const stocks = data.productosBajoStock.map(p => p.stock);
      assert.deepEqual(stocks, [...stocks].sort((a, b) => a - b));
    });

    it('las métricas son solo para admin', async () => {
      assert.equal((await pedir('GET', '/api/stats', { cookie: cookieCliente })).status, 403);
      assert.equal((await pedir('GET', '/api/stats')).status, 401);
    });
  });

  // ── 5. Gestión de productos ───────────────────────────────────────────────
  describe('Administración de productos', () => {
    it('el admin crea un producto en oferta y aparece en /Sale', async () => {
      const res = await pedir('POST', '/api/productos', {
        body: { nombre: 'Gafa Nueva', precio: 99.5, genero: 'unisex', stock: 4, sale: true },
        cookie: cookieAdmin
      });
      assert.equal(res.status, 201);
      ids.nuevo = res.data.id;
      const { data } = await pedir('GET', '/api/productos?sale=true');
      assert.ok(data.productos.some(p => p.id === ids.nuevo));
    });

    it('cambiar el stock queda registrado en el historial', async () => {
      const res = await pedir('PUT', `/api/productos/${ids.nuevo}`, { body: { stock: 9 }, cookie: cookieAdmin });
      assert.equal(res.status, 200);
      const hist = await pedir('GET', '/api/historial', { cookie: cookieAdmin });
      assert.ok(hist.data.some(h => h.accion === 'Actualización de Stock' && h.detalle.includes('de 4 a 9')));
    });

    it('editar solo el nombre después de una venta conserva el stock actual', async () => {
      const creado = await pedir('POST', '/api/productos', {
        body: { nombre: 'Gafa Stock Nombre', precio: 40, genero: 'unisex', stock: 10 },
        cookie: cookieAdmin
      });
      assert.equal(creado.status, 201);
      const id = creado.data.id;
      await prisma.producto.update({ where: { id }, data: { stock: { decrement: 3 } } });
      assert.equal(await stockDe(id), 7);

      const res = await pedir('PUT', `/api/productos/${id}`, {
        body: { nombre: 'Gafa Stock Nombre Editada' },
        cookie: cookieAdmin
      });
      assert.equal(res.status, 200);
      assert.equal(res.data.nombre, 'Gafa Stock Nombre Editada');
      assert.equal(await stockDe(id), 7);
    });

    it('una pestaña antigua que reenvía el stock sin stockEsperado sigue el comportamiento anterior', async () => {
      const creado = await pedir('POST', '/api/productos', {
        body: { nombre: 'Gafa Stock Pisado', precio: 40, genero: 'unisex', stock: 10 },
        cookie: cookieAdmin
      });
      const id = creado.data.id;
      await prisma.producto.update({ where: { id }, data: { stock: { decrement: 3 } } });
      assert.equal(await stockDe(id), 7);

      // Carga útil actual del panel: siempre incluye el stock que se abrió en el formulario
      const res = await pedir('PUT', `/api/productos/${id}`, {
        body: { nombre: 'Gafa Stock Pisado', stock: 10 },
        cookie: cookieAdmin
      });
      assert.equal(res.status, 200);
      assert.equal(await stockDe(id), 10);
    });

    it('cambiar el stock con el valor esperado desactualizado responde 409 y no pisa la venta', async () => {
      const creado = await pedir('POST', '/api/productos', {
        body: { nombre: 'Gafa Stock Conflicto', precio: 40, genero: 'unisex', stock: 10 },
        cookie: cookieAdmin
      });
      const id = creado.data.id;
      await prisma.producto.update({ where: { id }, data: { stock: { decrement: 3 } } });
      assert.equal(await stockDe(id), 7);

      const res = await pedir('PUT', `/api/productos/${id}`, {
        body: { stock: 12, stockEsperado: 10 },
        cookie: cookieAdmin
      });
      assert.equal(res.status, 409);
      assert.match(res.data.error, /stock cambió/i);
      assert.match(res.data.error, /recarga/i);
      assert.equal(await stockDe(id), 7);
    });

    it('cambiar el stock solo se aplica si nadie lo modificó desde que se abrió el formulario', async () => {
      const creado = await pedir('POST', '/api/productos', {
        body: { nombre: 'Gafa Stock Esperado', precio: 40, genero: 'unisex', stock: 8 },
        cookie: cookieAdmin
      });
      const id = creado.data.id;
      const res = await pedir('PUT', `/api/productos/${id}`, {
        body: { stock: 5, stockEsperado: 8 },
        cookie: cookieAdmin
      });
      assert.equal(res.status, 200);
      assert.equal(await stockDe(id), 5);
    });

    it('no se puede borrar un producto que ya se vendió (protege el historial de ventas)', async () => {
      const res = await pedir('DELETE', `/api/productos/${ids.oferta}`, { cookie: cookieAdmin });
      assert.equal(res.status, 400);
      assert.ok(await prisma.producto.findUnique({ where: { id: ids.oferta } }));
    });

    it('un producto sin ventas sí se puede borrar', async () => {
      assert.equal((await pedir('DELETE', `/api/productos/${ids.nuevo}`, { cookie: cookieAdmin })).status, 200);
    });

    it('un cliente no puede crear productos (403)', async () => {
      const res = await pedir('POST', '/api/productos', {
        body: { nombre: 'Hack', precio: 1, genero: 'x', stock: 1 }, cookie: cookieCliente
      });
      assert.equal(res.status, 403);
    });
  });

  // ── 6. Autenticación ──────────────────────────────────────────────────────
  describe('Autenticación', () => {
    it('datos inválidos devuelven 400 con mensaje (no 500)', async () => {
      const res = await pedir('POST', '/api/usuarios/login', { body: { email: 'no-es-email', password: 'x' } });
      assert.equal(res.status, 400);
      assert.match(res.data.error, /correo/);
    });

    it('usuario inexistente y contraseña errónea responden igual (401)', async () => {
      const a = await pedir('POST', '/api/usuarios/login', { body: { email: 'nadie@test.local', password: 'x' } });
      const b = await pedir('POST', '/api/usuarios/login', { body: { email: 'cliente@test.local', password: 'mala' } });
      assert.equal(a.status, 401);
      assert.equal(b.status, 401);
      assert.equal(a.data.error, b.data.error);
    });
    it('recuperar contraseña: respuesta neutra, enlace de un solo uso y cierre de sesiones', async () => {
      const crypto = (await import('node:crypto')).default;
      const bcrypt = (await import('bcrypt')).default;
      const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
      const u = await prisma.usuario.create({ data: { nombre: 'Olvido', email: 'olvido@test.local', password: await bcrypt.hash('Antigua123', 4) } });
      const sesion = await login('olvido@test.local', 'Antigua123');

      // Correo registrado e inexistente reciben la misma respuesta; solo el registrado genera token
      const a = await pedir('POST', '/api/usuarios/olvide-password', { body: { email: 'olvido@test.local' } });
      const b = await pedir('POST', '/api/usuarios/olvide-password', { body: { email: 'nadie@test.local' } });
      assert.equal(a.status, 200);
      assert.deepEqual(a.data, b.data);
      assert.equal(await prisma.passwordResetToken.count({ where: { usuarioId: u.id } }), 1);

      // Token conocido (en la BD solo se guarda su hash)
      const token = crypto.randomBytes(32).toString('hex');
      await prisma.passwordResetToken.deleteMany({ where: { usuarioId: u.id } });
      await prisma.passwordResetToken.create({ data: { token: hash(token), usuarioId: u.id, expiraEn: new Date(Date.now() + 60000) } });

      assert.equal((await pedir('POST', '/api/usuarios/restablecer-password', { body: { token, password: 'corta' } })).status, 400);
      const ok = await pedir('POST', '/api/usuarios/restablecer-password', { body: { token, password: 'Nueva12345' } });
      assert.equal(ok.status, 200);
      // Un solo uso, la contraseña antigua deja de valer y las sesiones abiertas se cierran
      assert.equal((await pedir('POST', '/api/usuarios/restablecer-password', { body: { token, password: 'Otra123456' } })).status, 400);
      assert.equal((await pedir('POST', '/api/usuarios/login', { body: { email: 'olvido@test.local', password: 'Antigua123' } })).status, 401);
      await login('olvido@test.local', 'Nueva12345');
      const refresh = sesion.split('; ').find(c => c.startsWith('refreshToken='));
      assert.equal(await prisma.refreshToken.count({ where: { token: refresh.split('=')[1] } }), 0);

      // Un enlace caducado no sirve
      const viejo = crypto.randomBytes(32).toString('hex');
      await prisma.passwordResetToken.create({ data: { token: hash(viejo), usuarioId: u.id, expiraEn: new Date(Date.now() - 1000) } });
      assert.equal((await pedir('POST', '/api/usuarios/restablecer-password', { body: { token: viejo, password: 'Nueva12345' } })).status, 400);
    });
  });

  // ── Seguridad de la cuenta ────────────────────────────────────────────────
  describe('Seguridad de la cuenta', () => {
    const email = 'segura@test.local';
    const perfil = (body, cookie) => pedir('PUT', '/api/usuarios/perfil', { body, cookie });

    before(async () => {
      const bcrypt = (await import('bcrypt')).default;
      await prisma.usuario.create({ data: { nombre: 'Segura', email, password: await bcrypt.hash('Password123', 10) } });
    });

    it('el nombre se cambia sin contraseña; el correo y la contraseña exigen la actual', async () => {
      const cookie = await login(email, 'Password123');
      assert.equal((await perfil({ nombre: 'Segura Dos', email, password: '' }, cookie)).status, 200);
      assert.match((await perfil({ email: 'otra@test.local' }, cookie)).data.error, /contraseña actual/);
      assert.match((await perfil({ password: 'NuevaClave1' }, cookie)).data.error, /contraseña actual/);
      const mala = await perfil({ password: 'NuevaClave1', passwordActual: 'incorrecta' }, cookie);
      assert.equal(mala.status, 400);
      assert.match(mala.data.error, /no es correcta/);
    });

    it('cambiar la contraseña cierra las demás sesiones y mantiene la actual', async () => {
      const otra = await login(email, 'Password123');
      const esta = await login(email, 'Password123');
      const res = await perfil({ password: 'NuevaClave1', passwordActual: 'Password123' }, esta);
      assert.equal(res.status, 200);
      const nueva = res.headers.getSetCookie().map(c => c.split(';')[0]).filter(c => !c.endsWith('=')).join('; ');
      assert.equal((await pedir('POST', '/api/usuarios/refresh', { cookie: otra })).status, 403);
      assert.equal((await pedir('POST', '/api/usuarios/refresh', { cookie: nueva })).status, 200);
      await login(email, 'NuevaClave1');
    });

    it('cerrar sesión invalida el refresh token (la cookie llega a /logout)', async () => {
      const res = await pedir('POST', '/api/usuarios/login', { body: { email, password: 'NuevaClave1' } });
      const refresh = res.headers.getSetCookie().find(c => c.startsWith('refreshToken=') && !c.startsWith('refreshToken=;'));
      assert.match(refresh, /Path=\/api\/usuarios;/);
      const cookie = refresh.split(';')[0];
      await pedir('POST', '/api/usuarios/logout', { cookie });
      assert.equal((await pedir('POST', '/api/usuarios/refresh', { cookie })).status, 403);
    });

    it('espacios y mayúsculas en el correo no saltan el límite de intentos', async () => {
      const estados = [];
      for (let i = 0; i < 12; i++) {
        const variante = ' '.repeat(i) + (i % 2 ? 'fuerza@test.local' : 'FUERZA@test.local');
        estados.push((await pedir('POST', '/api/usuarios/login', { body: { email: variante, password: 'x' } })).status);
      }
      assert.deepEqual(estados.slice(0, 10), Array(10).fill(401));
      assert.deepEqual(estados.slice(10), [429, 429]);
    });

    it('los pedidos de WhatsApp sin confirmar solo vencen si se configura el plazo', async () => {
      const { vencerPedidosWhatsApp } = await import('../src/services/pedidosCaducados.js');
      const stockAntes = await stockDe(ids.oferta);
      const { data } = await crearPedido([{ productoId: ids.oferta, cantidad: 1 }]);
      const manana = new Date(Date.now() + 25 * 3600 * 1000);
      delete process.env.HORAS_RESERVA_WHATSAPP;
      assert.deepEqual(await vencerPedidosWhatsApp(manana), []);
      process.env.HORAS_RESERVA_WHATSAPP = '24';
      assert.deepEqual(await vencerPedidosWhatsApp(), []); // aún dentro del plazo
      await prisma.pedido.updateMany({ where: { id: { not: data.pedido.id }, estado: 'pendiente' }, data: { estado: 'procesando' } });
      assert.deepEqual(await vencerPedidosWhatsApp(manana), [data.pedido.id]);
      assert.equal(await stockDe(ids.oferta), stockAntes);
      delete process.env.HORAS_RESERVA_WHATSAPP;
      ids.pedidoVencido = data.pedido.id;
      const pedido = await prisma.pedido.findUnique({ where: { id: ids.pedidoVencido } });
      assert.equal(pedido.estado, 'vencido');
      assert.equal(pedido.telefono, data.pedido.telefono); // se conserva el contacto
    });

    it('un pedido vencido se retoma al confirmarse y vuelve a descontar el stock una sola vez', async () => {
      const cambiar = (estado) => pedir('PUT', `/api/pedidos/admin/estado/${ids.pedidoVencido}`, { body: { estado }, cookie: cookieAdmin });
      const stockAntes = await stockDe(ids.oferta);
      assert.equal((await cambiar('pendiente')).status, 400); // volvería a vencer enseguida
      assert.equal((await cambiar('vencido')).status, 400); // vencer es solo automático
      assert.equal(await stockDe(ids.oferta), stockAntes);

      assert.equal((await cambiar('procesando')).status, 200);
      assert.equal(await stockDe(ids.oferta), stockAntes - 1);
    });

    it('un pedido vencido no se retoma sin stock, y cancelarlo no devuelve stock de más', async () => {
      await prisma.pedido.update({ where: { id: ids.pedidoVencido }, data: { estado: 'vencido' } });
      const { stock } = await prisma.producto.update({ where: { id: ids.oferta }, data: { stock: 0 } });
      const cambiar = (estado) => pedir('PUT', `/api/pedidos/admin/estado/${ids.pedidoVencido}`, { body: { estado }, cookie: cookieAdmin });
      const res = await cambiar('procesando');
      assert.equal(res.status, 400);
      assert.match(res.data.error, /Stock insuficiente/);
      assert.equal((await prisma.pedido.findUnique({ where: { id: ids.pedidoVencido } })).estado, 'vencido');
      assert.equal((await cambiar('cancelado')).status, 200);
      assert.equal(await stockDe(ids.oferta), stock);
    });
  });
});
