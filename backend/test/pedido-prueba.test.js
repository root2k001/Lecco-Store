/**
 * Pedidos de prueba y bloqueo de pedidos entregados.
 * Usa PostgreSQL local (TEST_DATABASE_URL). Mercado Pago se simula: no hay cobros reales.
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const HOSTS_PERMITIDOS = ['localhost', '127.0.0.1', 'db', 'host.docker.internal'];
const urlSegura = (() => {
  if (!TEST_DATABASE_URL) return false;
  try { return HOSTS_PERMITIDOS.includes(new URL(TEST_DATABASE_URL).hostname); } catch { return false; }
})();

if (!urlSegura) {
  console.warn('[test] Omitido: define TEST_DATABASE_URL con una base PostgreSQL LOCAL de pruebas (se vacía en cada ejecución).');
}

const fetchReal = globalThis.fetch;
const mp = {
  pagos: {},
  reset() { this.pagos = {}; }
};
globalThis.fetch = async (url, opciones = {}) => {
  const u = String(url);
  if (!u.startsWith('https://api.mercadopago.com/')) return fetchReal(url, opciones);
  const ruta = u.replace('https://api.mercadopago.com', '');
  if (ruta === '/checkout/preferences') {
    return new Response(JSON.stringify({
      id: 'pref-prueba',
      init_point: 'https://www.mercadopago.com.pe/checkout/v1/redirect?pref_id=pref-prueba',
      sandbox_init_point: 'https://sandbox.mercadopago.com.pe/checkout/v1/redirect?pref_id=pref-prueba'
    }), { status: 201 });
  }
  const pago = mp.pagos[ruta.replace('/v1/payments/', '')];
  return pago
    ? new Response(JSON.stringify(pago), { status: 200 })
    : new Response(JSON.stringify({ message: 'Payment not found' }), { status: 404 });
};

const SECRETO = 'secreto-webhook-prueba';
const firmar = (dataId, requestId, ts = '1704908010') => {
  const v1 = crypto.createHmac('sha256', SECRETO).update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest('hex');
  return `ts=${ts},v1=${v1}`;
};

describe('Pedidos de prueba y entregados', { skip: !urlSegura }, () => {
  let server;
  let base;
  let prisma;
  let cookieAdmin;
  let cookieCliente;
  let productoId;
  let adminId;

  const pedir = async (metodo, ruta, { body, cookie, headers = {} } = {}) => {
    const res = await fetch(base + ruta, {
      method: metodo,
      headers: {
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers
      },
      body: body ? JSON.stringify(body) : undefined
    });
    return { status: res.status, data: await res.json().catch(() => null), headers: res.headers };
  };

  const login = async (email) => {
    const res = await pedir('POST', '/api/usuarios/login', { body: { email, password: 'Password123' } });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    return res.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  };

  const stock = async () => (await prisma.producto.findUnique({ where: { id: productoId } })).stock;

  const crearPedido = (cantidad = 2, extra = {}) => pedir('POST', '/api/pedidos', {
    body: { items: [{ productoId, cantidad }], direccion: 'Av. Test 123', ciudad: 'Lima', telefono: '900000000', ...extra }
  });

  const cambiarEstado = (id, estado, cookie = cookieAdmin, extra = {}) =>
    pedir('PUT', `/api/pedidos/admin/estado/${id}`, { body: { estado, ...extra }, cookie });

  const marcarPrueba = (id, esPrueba, cookie = cookieAdmin) =>
    pedir('PUT', `/api/pedidos/admin/prueba/${id}`, { body: { esPrueba }, cookie });

  const webhook = (pagoId, requestId = 'req-' + pagoId) => pedir('POST', `/api/webhooks/mercadopago?data.id=${pagoId}&type=payment`, {
    body: { type: 'payment', action: 'payment.updated', data: { id: String(pagoId) } },
    headers: { 'x-signature': firmar(String(pagoId), requestId), 'x-request-id': requestId }
  });

  before(async () => {
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    process.env.JWT_SECRET = 'secreto-solo-para-tests';
    process.env.NODE_ENV = 'test';
    process.env.RESEND_API_KEY = '';
    process.env.BREVO_API_KEY = '';
    process.env.MERCADOPAGO_ACCESS_TOKEN = 'TEST-token';
    process.env.MERCADOPAGO_WEBHOOK_SECRET = SECRETO;
    process.env.FRONTEND_URL = 'https://tienda.test';
    process.env.BACKEND_PUBLIC_URL = 'https://api.tienda.test';

    const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    execSync('npx prisma migrate deploy', {
      cwd: backendDir,
      env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
      stdio: 'pipe'
    });

    prisma = (await import('../src/prisma.js')).default;
    const app = (await import('../src/app.js')).default;
    const bcrypt = (await import('bcrypt')).default;

    await prisma.$executeRawUnsafe(
      'TRUNCATE "Campana","ItemPedido","Pedido","HistorialCambios","RefreshToken","PasswordResetToken","MensajeContacto","Producto","Usuario" RESTART IDENTITY CASCADE'
    );

    const hash = await bcrypt.hash('Password123', 10);
    adminId = (await prisma.usuario.create({ data: { nombre: 'Admin', email: 'admin-prueba@test.local', password: hash, rol: 'admin' } })).id;
    await prisma.usuario.create({ data: { nombre: 'Cliente', email: 'cliente-prueba@test.local', password: hash } });
    productoId = (await prisma.producto.create({ data: { nombre: 'Gafa Prueba', precio: '50.00', genero: 'unisex', stock: 20 } })).id;

    server = app.listen(0);
    await new Promise(r => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
    cookieAdmin = await login('admin-prueba@test.local');
    cookieCliente = await login('cliente-prueba@test.local');
  });

  after(async () => {
    if (server) await new Promise(r => server.close(r));
    if (prisma) await prisma.$disconnect();
  });

  beforeEach(() => { mp.reset(); });

  it('un pedido nuevo nace como real aunque el cliente envíe esPrueba', async () => {
    const res = await crearPedido(1, { esPrueba: true });
    assert.equal(res.status, 201);
    assert.equal(res.data.pedido.esPrueba, false);
    const guardado = await prisma.pedido.findUnique({ where: { id: res.data.pedido.id } });
    assert.equal(guardado.esPrueba, false);
  });

  it('un cliente no puede marcar un pedido de prueba (403) y sin sesión responde 401', async () => {
    const pedido = (await crearPedido(1)).data.pedido;
    assert.equal((await marcarPrueba(pedido.id, true, cookieCliente)).status, 403);
    assert.equal((await pedir('PUT', `/api/pedidos/admin/prueba/${pedido.id}`, { body: { esPrueba: true } })).status, 401);
    assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).esPrueba, false);
  });

  it('el admin marca y desmarca la prueba, también si ya está entregado, y queda en el historial', async () => {
    const pedido = (await crearPedido(1)).data.pedido;
    assert.equal((await cambiarEstado(pedido.id, 'entregado')).status, 200);

    const marcado = await marcarPrueba(pedido.id, true);
    assert.equal(marcado.status, 200);
    assert.equal(marcado.data.esPrueba, true);
    assert.equal(marcado.data.estado, 'entregado');

    const hist = await prisma.historialCambios.findMany({ where: { accion: 'Pedido de Prueba' }, orderBy: { id: 'desc' } });
    assert.ok(hist[0].detalle.includes(`Pedido #${pedido.id}`));
    assert.equal(hist[0].adminId, adminId);
    assert.match(hist[0].detalle, /marcado como pedido de prueba/);

    const desmarcado = await marcarPrueba(pedido.id, false);
    assert.equal(desmarcado.status, 200);
    assert.equal(desmarcado.data.esPrueba, false);
    const hist2 = await prisma.historialCambios.findFirst({
      where: { accion: 'Pedido de Prueba', detalle: { contains: `Pedido #${pedido.id} desmarcado` } }
    });
    assert.ok(hist2);
    assert.equal(hist2.adminId, adminId);
  });

  it('un pedido real entregado no cambia de estado y el stock no se mueve', async () => {
    const antes = await stock();
    const pedido = (await crearPedido(2)).data.pedido;
    assert.equal(await stock(), antes - 2);
    assert.equal((await cambiarEstado(pedido.id, 'entregado')).status, 200);

    const cancelar = await cambiarEstado(pedido.id, 'cancelado', cookieAdmin, { motivo: 'no debería' });
    assert.equal(cancelar.status, 400);
    assert.match(cancelar.data.error, /pedido entregado/i);
    assert.match(cancelar.data.error, /prueba/i);

    const pendiente = await cambiarEstado(pedido.id, 'pendiente');
    assert.equal(pendiente.status, 400);

    const actual = await prisma.pedido.findUnique({ where: { id: pedido.id } });
    assert.equal(actual.estado, 'entregado');
    assert.equal(actual.esPrueba, false);
    assert.equal(await stock(), antes - 2);
  });

  it('un pedido de prueba entregado sí puede cambiar de estado; cancelarlo devuelve el stock una sola vez', async () => {
    const antes = await stock();
    const pedido = (await crearPedido(2)).data.pedido;
    assert.equal((await cambiarEstado(pedido.id, 'entregado')).status, 200);
    assert.equal((await marcarPrueba(pedido.id, true)).status, 200);
    assert.equal(await stock(), antes - 2);

    const aPendiente = await cambiarEstado(pedido.id, 'pendiente');
    assert.equal(aPendiente.status, 200);
    assert.equal(aPendiente.data.estado, 'pendiente');
    // entregado y pendiente apartan stock: no se mueve
    assert.equal(await stock(), antes - 2);

    assert.equal((await cambiarEstado(pedido.id, 'entregado')).status, 200);

    const [uno, otro] = await Promise.all([
      cambiarEstado(pedido.id, 'cancelado', cookieAdmin, { motivo: 'prueba concurrente' }),
      cambiarEstado(pedido.id, 'cancelado', cookieAdmin, { motivo: 'prueba concurrente' })
    ]);
    const estadosHttp = [uno.status, otro.status].sort();
    assert.deepEqual(estadosHttp, [200, 400]);
    assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).estado, 'cancelado');
    // cancelar deja de apartar stock: se devuelven las 2 unidades, una sola vez
    assert.equal(await stock(), antes);
  });

  it('un aviso de reembolso actualiza el pago de un pedido ya entregado', async () => {
    const creado = await crearPedido(1, { metodoPago: 'mercadopago' });
    assert.equal(creado.status, 201);
    const pedidoId = creado.data.pedido.id;
    mp.pagos['8001'] = {
      id: 8001, status: 'approved', external_reference: String(pedidoId),
      transaction_amount: 50, currency_id: 'PEN'
    };
    assert.equal((await webhook(8001)).status, 200);
    assert.equal((await prisma.pedido.findUnique({ where: { id: pedidoId } })).estadoPago, 'aprobado');

    assert.equal((await cambiarEstado(pedidoId, 'entregado')).status, 200);

    mp.pagos['8001'] = {
      id: 8001, status: 'refunded', external_reference: String(pedidoId),
      transaction_amount: 50, currency_id: 'PEN'
    };
    assert.equal((await webhook(8001)).status, 200);

    const pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estado, 'entregado');
    assert.equal(pedido.estadoPago, 'reembolsado');
    assert.equal(pedido.esPrueba, false);
  });
});
