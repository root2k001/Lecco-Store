/**
 * Tests de la pasarela Mercado Pago. MP se SIMULA (no se llama a la API real).
 * - mercadoPagoService: unitarios, no necesitan base de datos.
 * - Flujo (pedido → preferencia → webhook/retorno): necesitan TEST_DATABASE_URL
 *   local, igual que flujo-negocio.test.js (la base se vacía en cada ejecución).
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// ── Simulación de Mercado Pago: intercepta fetch a api.mercadopago.com ──────
const fetchReal = globalThis.fetch;
const mp = {
  llamadas: [],
  caido: false,
  pagos: {}, // id → respuesta de GET /v1/payments/:id
  reset() { this.llamadas = []; this.caido = false; this.pagos = {}; }
};
globalThis.fetch = async (url, opciones = {}) => {
  const u = String(url);
  if (!u.startsWith('https://api.mercadopago.com/')) return fetchReal(url, opciones);
  const ruta = u.replace('https://api.mercadopago.com', '');
  mp.llamadas.push({
    metodo: opciones.method || 'GET',
    ruta,
    headers: opciones.headers || {},
    body: opciones.body ? JSON.parse(opciones.body) : null
  });
  if (mp.caido) return new Response(JSON.stringify({ message: 'caído (simulado)' }), { status: 500 });
  if (ruta === '/checkout/preferences') {
    return new Response(JSON.stringify({
      id: 'pref-123',
      init_point: 'https://www.mercadopago.com.pe/checkout/v1/redirect?pref_id=pref-123',
      sandbox_init_point: 'https://sandbox.mercadopago.com.pe/checkout/v1/redirect?pref_id=pref-123'
    }), { status: 201 });
  }
  const pago = mp.pagos[ruta.replace('/v1/payments/', '')];
  return pago
    ? new Response(JSON.stringify(pago), { status: 200 })
    : new Response(JSON.stringify({ message: 'Payment not found' }), { status: 404 });
};

const SECRETO = 'secreto-webhook-test';
const configurarMP = () => {
  process.env.MERCADOPAGO_ACCESS_TOKEN = 'TEST-token';
  process.env.MERCADOPAGO_WEBHOOK_SECRET = SECRETO;
  process.env.FRONTEND_URL = 'https://tienda.test';
  process.env.BACKEND_PUBLIC_URL = 'https://api.tienda.test';
};

const firmar = (dataId, requestId, ts = '1704908010') => {
  const v1 = crypto.createHmac('sha256', SECRETO).update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest('hex');
  return `ts=${ts},v1=${v1}`;
};

// ── 1. mercadoPagoService (sin base de datos) ───────────────────────────────
describe('mercadoPagoService', () => {
  let servicio;
  before(async () => { servicio = await import('../src/services/mercadoPagoService.js'); });
  beforeEach(() => { mp.reset(); configurarMP(); });

  it('mercadoPagoHabilitado depende del access token', () => {
    assert.equal(servicio.mercadoPagoHabilitado(), true);
    process.env.MERCADOPAGO_ACCESS_TOKEN = '';
    assert.equal(servicio.mercadoPagoHabilitado(), false);
  });

  it('construirPreferencia usa precios de BD, PEN, referencia y URLs públicas', () => {
    const pref = servicio.construirPreferencia(
      { id: 7 },
      [{ productoId: 3, nombre: 'Gafa', cantidad: 2, precioUnit: '19.90' }],
      new Date('2026-01-01T00:00:00Z')
    );
    assert.deepEqual(pref.items, [{ id: '3', title: 'Gafa', quantity: 2, unit_price: 19.9, currency_id: 'PEN', category_id: 'fashion' }]);
    assert.equal(pref.payer, undefined);
    assert.equal(pref.external_reference, '7');
    assert.equal(pref.back_urls.success, 'https://tienda.test/pago/resultado');
    assert.equal(pref.auto_return, 'approved');
    assert.equal(pref.notification_url, 'https://api.tienda.test/api/webhooks/mercadopago');
    assert.equal(pref.expiration_date_to, '2026-01-02T00:00:00.000Z');
  });

  it('construirPreferencia envía datos del comprador y del producto para el antifraude', () => {
    const pref = servicio.construirPreferencia(
      { id: 8, telefono: '+51 966 894 989', direccion: 'Av. Próceres 675', codigoPostal: '15107' },
      [{ productoId: 3, nombre: 'Gafa', cantidad: 1, precioUnit: 9, descripcion: 'Lentes de sol', imagen: 'https://res.cloudinary.com/x.jpg' }],
      new Date('2026-01-01T00:00:00Z'),
      { nombre: 'Ana María Pérez', email: 'ana@test.pe' }
    );
    assert.deepEqual(pref.payer, {
      name: 'Ana',
      surname: 'María Pérez',
      email: 'ana@test.pe',
      phone: { area_code: '51', number: '966894989' },
      address: { street_name: 'Av. Próceres 675', zip_code: '15107' }
    });
    assert.equal(pref.items[0].description, 'Lentes de sol');
    assert.equal(pref.items[0].picture_url, 'https://res.cloudinary.com/x.jpg');
  });

  it('un invitado solo envía teléfono y dirección; imágenes no https se omiten', () => {
    const pref = servicio.construirPreferencia(
      { id: 9, telefono: '966894989' },
      [{ productoId: 1, nombre: 'X', cantidad: 1, precioUnit: 10, imagen: 'http://inseguro/x.jpg' }]
    );
    assert.deepEqual(pref.payer, { phone: { area_code: '51', number: '966894989' } });
  });

  it('el teléfono del pagador no duplica el prefijo 51, tampoco en fijos antiguos', () => {
    const movil = servicio.construirPagador({ telefono: '+51 966 894 989' }, null);
    assert.deepEqual(movil.phone, { area_code: '51', number: '966894989' });
    const fijo = servicio.construirPagador({ telefono: '+51 1 234 5678' }, null);
    assert.deepEqual(fijo.phone, { area_code: '51', number: '12345678' });
    const puno = servicio.construirPagador({ telefono: '+51 51 234567' }, null);
    assert.deepEqual(puno.phone, { area_code: '51', number: '51234567' });
  });

  it('con URLs locales (http) no envía auto_return ni notification_url', () => {
    process.env.FRONTEND_URL = 'http://localhost:5173,http://localhost:80';
    process.env.BACKEND_PUBLIC_URL = '';
    const pref = servicio.construirPreferencia({ id: 1 }, []);
    assert.equal(pref.back_urls.success, 'http://localhost:5173/pago/resultado');
    assert.equal(pref.auto_return, undefined);
    assert.equal(pref.notification_url, undefined);
  });

  it('crearPreferencia envía el token y la clave de idempotencia; usa el checkout sandbox con TEST-', async () => {
    const r = await servicio.crearPreferencia({ id: 9 }, [{ productoId: 1, nombre: 'X', cantidad: 1, precioUnit: 10 }]);
    assert.equal(r.id, 'pref-123');
    assert.match(r.initPoint, /sandbox/);
    const [llamada] = mp.llamadas;
    assert.equal(llamada.headers.Authorization, 'Bearer TEST-token');
    assert.equal(llamada.headers['X-Idempotency-Key'], 'lecco-pedido-9');
  });

  it('mapearEstadoPago traduce los estados de MP', () => {
    assert.equal(servicio.mapearEstadoPago('approved'), 'aprobado');
    assert.equal(servicio.mapearEstadoPago('rejected'), 'rechazado');
    assert.equal(servicio.mapearEstadoPago('cancelled'), 'rechazado');
    assert.equal(servicio.mapearEstadoPago('refunded'), 'reembolsado');
    assert.equal(servicio.mapearEstadoPago('in_process'), 'pendiente');
  });

  it('verificarFirmaWebhook acepta firmas válidas y rechaza las alteradas', () => {
    assert.equal(servicio.verificarFirmaWebhook({ firma: firmar('123', 'req-1'), requestId: 'req-1', dataId: '123' }), true);
    assert.equal(servicio.verificarFirmaWebhook({ firma: firmar('123', 'req-1'), requestId: 'req-1', dataId: '124' }), false);
    assert.equal(servicio.verificarFirmaWebhook({ firma: 'basura', requestId: 'req-1', dataId: '123' }), false);
    process.env.MERCADOPAGO_WEBHOOK_SECRET = '';
    assert.equal(servicio.verificarFirmaWebhook({ firma: 'x', requestId: 'r', dataId: '1' }), null);
  });
});

// ── 2. Flujo con base de datos ──────────────────────────────────────────────
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const HOSTS_PERMITIDOS = ['localhost', '127.0.0.1', 'db', 'host.docker.internal'];
const urlSegura = (() => {
  if (!TEST_DATABASE_URL) return false;
  try { return HOSTS_PERMITIDOS.includes(new URL(TEST_DATABASE_URL).hostname); } catch { return false; }
})();

describe('Flujo de pago con Mercado Pago', { skip: !urlSegura && 'define TEST_DATABASE_URL (local)' }, () => {
  let server;
  let base;
  let prisma;
  let productoId;

  const pedir = async (metodo, ruta, { body, headers = {} } = {}) => {
    const res = await fetch(base + ruta, {
      method: metodo,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined
    });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const stock = async () => (await prisma.producto.findUnique({ where: { id: productoId } })).stock;
  const crearPedidoMP = () => pedir('POST', '/api/pedidos', {
    body: { items: [{ productoId, cantidad: 2 }], direccion: 'Av. Test 1', ciudad: 'Lima', telefono: '999000111', metodoPago: 'mercadopago' }
  });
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

    const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    execSync('npx prisma migrate deploy', { cwd: backendDir, env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL }, stdio: 'pipe' });

    prisma = (await import('../src/prisma.js')).default;
    const app = (await import('../src/app.js')).default;
    await prisma.$executeRawUnsafe(
      'TRUNCATE "Campana","ItemPedido","Pedido","HistorialCambios","RefreshToken","PasswordResetToken","MensajeContacto","Producto","Usuario" RESTART IDENTITY CASCADE'
    );
    productoId = (await prisma.producto.create({ data: { nombre: 'Gafa MP', precio: '50.00', stock: 50, genero: 'unisex' } })).id;

    server = app.listen(0);
    await new Promise(r => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) await new Promise(r => server.close(r));
    if (prisma) await prisma.$disconnect();
  });

  beforeEach(() => { mp.reset(); configurarMP(); });

  it('/metodos-pago informa si Mercado Pago está disponible', async () => {
    assert.deepEqual((await pedir('GET', '/api/pedidos/metodos-pago')).data, { whatsapp: true, mercadopago: true });
    process.env.MERCADOPAGO_ACCESS_TOKEN = '';
    assert.equal((await pedir('GET', '/api/pedidos/metodos-pago')).data.mercadopago, false);
  });

  it('pedido por WhatsApp no llama a Mercado Pago', async () => {
    const { status, data } = await pedir('POST', '/api/pedidos', { body: { items: [{ productoId, cantidad: 1 }], direccion: 'Av. Test 1', ciudad: 'Lima', telefono: '999000111' } });
    assert.equal(status, 201);
    assert.equal(data.pedido.metodoPago, 'whatsapp');
    assert.equal(data.initPoint, undefined);
    assert.equal(mp.llamadas.length, 0);
  });

  it('sin token, pedir Mercado Pago responde 503 y no crea el pedido', async () => {
    process.env.MERCADOPAGO_ACCESS_TOKEN = '';
    const antes = await stock();
    const { status } = await crearPedidoMP();
    assert.equal(status, 503);
    assert.equal(await stock(), antes);
  });

  it('crea la preferencia con el precio de BD y devuelve el initPoint', async () => {
    const { status, data } = await crearPedidoMP();
    assert.equal(status, 201);
    assert.match(data.initPoint, /pref_id=pref-123/);
    assert.equal(data.pedido.mpPreferenciaId, 'pref-123');
    const pref = mp.llamadas[0].body;
    assert.equal(pref.items[0].unit_price, 50);
    assert.equal(pref.external_reference, String(data.pedido.id));
  });

  it('si MP falla, responde 502, cancela el pedido y devuelve el stock', async () => {
    mp.caido = true;
    const antes = await stock();
    const { status } = await crearPedidoMP();
    assert.equal(status, 502);
    assert.equal(await stock(), antes);
    const ultimo = await prisma.pedido.findFirst({ orderBy: { id: 'desc' } });
    assert.equal(ultimo.estado, 'cancelado');
  });

  it('webhook con firma inválida responde 401', async () => {
    const { status } = await pedir('POST', '/api/webhooks/mercadopago?data.id=1&type=payment', {
      body: { type: 'payment', data: { id: '1' } },
      headers: { 'x-signature': 'ts=1,v1=abc', 'x-request-id': 'r' }
    });
    assert.equal(status, 401);
  });

  it('webhook de pago aprobado marca el pedido como pagado y en proceso; un rechazo posterior no lo pisa', async () => {
    const { data } = await crearPedidoMP();
    const pedidoId = data.pedido.id;
    mp.pagos['1001'] = { id: 1001, status: 'approved', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };
    mp.pagos['1002'] = { id: 1002, status: 'rejected', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };

    assert.equal((await webhook(1001)).status, 200);
    let pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estadoPago, 'aprobado');
    assert.equal(pedido.estado, 'procesando');
    assert.equal(pedido.mpPagoId, '1001');

    await webhook(1002);
    pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estadoPago, 'aprobado');
  });

  it('un pago rechazado guarda el motivo (status_detail) y lo devuelve al confirmar', async () => {
    const { data } = await crearPedidoMP();
    mp.pagos['4001'] = { id: 4001, status: 'rejected', status_detail: 'cc_rejected_high_risk', external_reference: String(data.pedido.id), transaction_amount: 100 };
    await webhook(4001);
    const pedido = await prisma.pedido.findUnique({ where: { id: data.pedido.id } });
    assert.equal(pedido.estadoPago, 'rechazado');
    assert.equal(pedido.mpDetalleEstado, 'cc_rejected_high_risk');
    const r = await pedir('POST', '/api/pedidos/pago/confirmar', { body: { pagoId: '4001' } });
    assert.equal(r.data.detalle, 'cc_rejected_high_risk');
  });

  it('un importe menor al total deja el pago en revisión', async () => {
    const { data } = await crearPedidoMP();
    mp.pagos['2001'] = { id: 2001, status: 'approved', external_reference: String(data.pedido.id), transaction_amount: 1, currency_id: 'PEN' };
    await webhook(2001);
    const pedido = await prisma.pedido.findUnique({ where: { id: data.pedido.id } });
    assert.equal(pedido.estadoPago, 'revision');
    assert.equal(pedido.estado, 'pendiente');
  });

  it('/pago/confirmar sincroniza el pago al volver del checkout', async () => {
    const { data } = await crearPedidoMP();
    mp.pagos['3001'] = { id: 3001, status: 'in_process', external_reference: String(data.pedido.id), transaction_amount: 100 };
    const r = await pedir('POST', '/api/pedidos/pago/confirmar', { body: { pagoId: '3001' } });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data, { pedidoId: data.pedido.id, estadoPago: 'pendiente', estado: 'pendiente', detalle: null });

    assert.equal((await pedir('POST', '/api/pedidos/pago/confirmar', { body: { pagoId: 'abc' } })).status, 400);
    assert.equal((await pedir('POST', '/api/pedidos/pago/confirmar', { body: { pagoId: '9999' } })).status, 502);
  });
  it('cancela los pedidos de MP no pagados tras caducar el checkout y devuelve el stock', async () => {
    const { cancelarPedidosMPCaducados } = await import('../src/services/pedidosCaducados.js');
    const viejo = (await crearPedidoMP()).data.pedido.id;
    const enProceso = (await crearPedidoMP()).data.pedido.id;
    const reciente = (await crearPedidoMP()).data.pedido.id;
    const hace26h = new Date(Date.now() - 26 * 3600 * 1000);
    await prisma.pedido.updateMany({ where: { id: { in: [viejo, enProceso] } }, data: { creadoEn: hace26h } });
    await prisma.pedido.update({ where: { id: enProceso }, data: { mpPagoId: '777' } }); // pago en revisión de MP
    const antes = await stock();

    const cancelados = await cancelarPedidosMPCaducados();
    assert.ok(cancelados.includes(viejo));
    assert.ok(!cancelados.includes(enProceso) && !cancelados.includes(reciente));
    assert.equal(await stock(), antes + 2);
    const p = await prisma.pedido.findUnique({ where: { id: viejo } });
    assert.equal(p.estado, 'cancelado');
    assert.equal(p.mpDetalleEstado, 'checkout_expirado');
    // Idempotente: una segunda pasada no devuelve el stock otra vez
    assert.deepEqual(await cancelarPedidosMPCaducados(), []);
    assert.equal(await stock(), antes + 2);

    // Si luego llega un pago aprobado para el pedido cancelado, queda en revisión (no se prepara)
    mp.pagos['5001'] = { id: 5001, status: 'approved', external_reference: String(viejo), transaction_amount: 100, currency_id: 'PEN' };
    await webhook(5001);
    const tras = await prisma.pedido.findUnique({ where: { id: viejo } });
    assert.equal(tras.estado, 'cancelado');
    assert.equal(tras.estadoPago, 'revision');
  });
  it('el pago aprobado envía una sola confirmación por correo aunque lleguen webhook y retorno a la vez', async () => {
    const { enviarConfirmacionPedido } = await import('../src/services/correosPedido.js');
    const avisos = [];
    const warnOriginal = console.warn;
    console.warn = (...args) => { avisos.push(args.join(' ')); };
    try {
      // Pedido de invitado: no hay correo al que enviar
      const invitado = (await crearPedidoMP()).data.pedido.id;
      assert.equal(await enviarConfirmacionPedido(invitado), false);

      // Pedido de un cliente: se intenta enviar (sin RESEND_API_KEY en tests, solo se registra)
      const u = await prisma.usuario.create({ data: { nombre: 'Compradora', email: 'compra@test.local', password: 'x' } });
      const conCuenta = (await crearPedidoMP()).data.pedido.id;
      await prisma.pedido.update({ where: { id: conCuenta }, data: { usuarioId: u.id } });
      assert.equal(await enviarConfirmacionPedido(conCuenta), true);

      avisos.length = 0;
      mp.pagos['6001'] = { id: 6001, status: 'approved', external_reference: String(conCuenta), transaction_amount: 100, currency_id: 'PEN' };
      await Promise.all([webhook(6001), pedir('POST', '/api/pedidos/pago/confirmar', { body: { pagoId: '6001' } })]);
      await new Promise(r => setTimeout(r, 200));
      assert.equal(avisos.filter(a => a.includes('RESEND_API_KEY')).length, 1);
      assert.equal((await prisma.pedido.findUnique({ where: { id: conCuenta } })).estado, 'procesando');
    } finally {
      console.warn = warnOriginal;
    }
  });

  // Pedido MP directo en BD: las pruebas de carrera no deben chocar con el límite de creación.
  const crearPedidoMPLocal = () => prisma.$transaction(async (tx) => {
    await tx.producto.update({ where: { id: productoId }, data: { stock: { decrement: 2 } } });
    return tx.pedido.create({
      data: {
        total: '100.00',
        direccion: 'Av. Test 1',
        ciudad: 'Lima',
        metodoPago: 'mercadopago',
        items: { create: [{ productoId, cantidad: 2, precioUnit: '50.00' }] }
      }
    });
  });

  // Reproduce la ventana entre leer el pedido y escribir el pago: otra operación cambia el estado.
  const alLeerPedido = (pedidoId, duranteLaLectura) => {
    const original = prisma.pedido.findUnique.bind(prisma.pedido);
    let pendiente = true;
    prisma.pedido.findUnique = async (args) => {
      const pedido = await original(args);
      if (pendiente && pedido?.id === pedidoId) {
        pendiente = false;
        await duranteLaLectura();
      }
      return pedido;
    };
    return () => { prisma.pedido.findUnique = original; };
  };

  const devolverStockDelPedido = async (pedidoId, estado) => {
    await prisma.$transaction(async (tx) => {
      await tx.pedido.update({ where: { id: pedidoId }, data: { estado } });
      const items = await tx.itemPedido.findMany({ where: { pedidoId } });
      for (const item of items) {
        await tx.producto.update({ where: { id: item.productoId }, data: { stock: { increment: item.cantidad } } });
      }
    });
  };

  it('si la aprobación coincide con una cancelación, el pedido no vuelve a preparación y el pago queda en revisión', async () => {
    const pedidoCreado = await crearPedidoMPLocal();
    const pedidoId = pedidoCreado.id;
    const stockTrasPedido = await stock();
    mp.pagos['8001'] = { id: 8001, status: 'approved', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };

    const restaurar = alLeerPedido(pedidoId, () => devolverStockDelPedido(pedidoId, 'cancelado'));
    try {
      assert.equal((await webhook(8001)).status, 200);
    } finally {
      restaurar();
    }

    const pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estado, 'cancelado');
    assert.equal(pedido.estadoPago, 'revision');
    assert.equal(await stock(), stockTrasPedido + 2);
  });

  it('si la aprobación coincide con un vencimiento, el pedido no vuelve a preparación y el pago queda en revisión', async () => {
    const pedidoCreado = await crearPedidoMPLocal();
    const pedidoId = pedidoCreado.id;
    const stockTrasPedido = await stock();
    mp.pagos['8002'] = { id: 8002, status: 'approved', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };

    const restaurar = alLeerPedido(pedidoId, () => devolverStockDelPedido(pedidoId, 'vencido'));
    try {
      assert.equal((await webhook(8002)).status, 200);
    } finally {
      restaurar();
    }

    const pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estado, 'vencido');
    assert.equal(pedido.estadoPago, 'revision');
    assert.equal(await stock(), stockTrasPedido + 2);
  });

  it('un pago aprobado de un pedido ya vencido queda en revisión y no lo reactiva', async () => {
    const pedidoCreado = await crearPedidoMPLocal();
    const pedidoId = pedidoCreado.id;
    const stockTrasPedido = await stock();
    await devolverStockDelPedido(pedidoId, 'vencido');
    mp.pagos['8003'] = { id: 8003, status: 'approved', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };

    await webhook(8003);
    const pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estado, 'vencido');
    assert.equal(pedido.estadoPago, 'revision');
    assert.equal(await stock(), stockTrasPedido + 2);
  });

  it('un rechazo simultáneo no sobrescribe un pago ya aprobado', async () => {
    const pedidoCreado = await crearPedidoMPLocal();
    const pedidoId = pedidoCreado.id;
    mp.pagos['8101'] = { id: 8101, status: 'approved', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };
    mp.pagos['8102'] = { id: 8102, status: 'rejected', status_detail: 'cc_rejected_other_reason', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };

    const original = prisma.pedido.findUnique.bind(prisma.pedido);
    let liberar;
    const pausa = new Promise((resolve) => { liberar = resolve; });
    let lecturas = 0;
    prisma.pedido.findUnique = async (args) => {
      const pedido = await original(args);
      lecturas += 1;
      if (lecturas === 1) await pausa;
      return pedido;
    };

    try {
      const rechazo = webhook(8102);
      const inicio = Date.now();
      while (lecturas < 1 && Date.now() - inicio < 2000) await new Promise(r => setTimeout(r, 10));
      assert.equal(lecturas, 1);
      assert.equal((await webhook(8101)).status, 200);
      liberar();
      assert.equal((await rechazo).status, 200);
    } finally {
      prisma.pedido.findUnique = original;
    }

    const pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estadoPago, 'aprobado');
    assert.equal(pedido.estado, 'procesando');
    assert.equal(pedido.mpPagoId, '8101');
  });

  it('un reembolso del mismo pago aprobado se registra y no devuelve el stock otra vez', async () => {
    const pedidoCreado = await crearPedidoMPLocal();
    const pedidoId = pedidoCreado.id;
    const stockTrasPedido = await stock();
    mp.pagos['8201'] = { id: 8201, status: 'approved', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };
    await webhook(8201);
    mp.pagos['8201'] = { id: 8201, status: 'refunded', status_detail: 'refunded', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };
    await webhook(8201);
    await webhook(8201);

    const pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estadoPago, 'reembolsado');
    assert.equal(pedido.estado, 'procesando');
    assert.equal(await stock(), stockTrasPedido);
  });

  it('repetir la notificación de un pago aprobado no cambia el pedido ni el stock', async () => {
    const pedidoCreado = await crearPedidoMPLocal();
    const pedidoId = pedidoCreado.id;
    const stockTrasPedido = await stock();
    mp.pagos['8301'] = { id: 8301, status: 'approved', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };
    await webhook(8301);
    await webhook(8301);
    await pedir('POST', '/api/pedidos/pago/confirmar', { body: { pagoId: '8301' } });

    const pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estadoPago, 'aprobado');
    assert.equal(pedido.estado, 'procesando');
    assert.equal(await stock(), stockTrasPedido);
  });

  it('el rechazo de otro intento no borra un pago en revisión de un pedido cancelado', async () => {
    const pedidoCreado = await crearPedidoMPLocal();
    const pedidoId = pedidoCreado.id;
    await devolverStockDelPedido(pedidoId, 'cancelado');
    mp.pagos['9001'] = { id: 9001, status: 'approved', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };
    mp.pagos['9002'] = { id: 9002, status: 'rejected', status_detail: 'cc_rejected_other_reason', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };

    await webhook(9001);
    let pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estado, 'cancelado');
    assert.equal(pedido.estadoPago, 'revision');
    assert.equal(pedido.mpPagoId, '9001');

    await webhook(9002);
    pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estado, 'cancelado');
    assert.equal(pedido.estadoPago, 'revision');
    assert.equal(pedido.mpPagoId, '9001');
  });

  it('el rechazo de otro intento no borra una revisión por importe menor', async () => {
    const pedidoCreado = await crearPedidoMPLocal();
    const pedidoId = pedidoCreado.id;
    mp.pagos['9101'] = { id: 9101, status: 'approved', external_reference: String(pedidoId), transaction_amount: 1, currency_id: 'PEN' };
    mp.pagos['9102'] = { id: 9102, status: 'rejected', status_detail: 'cc_rejected_insufficient_amount', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };
    mp.pagos['9103'] = { id: 9103, status: 'pending', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };

    await webhook(9101);
    let pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estadoPago, 'revision');
    assert.equal(pedido.mpPagoId, '9101');

    await webhook(9102);
    await webhook(9103);
    pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estadoPago, 'revision');
    assert.equal(pedido.mpPagoId, '9101');
    assert.equal(pedido.estado, 'pendiente');
  });

  it('un reembolso del mismo pago en revisión sí se registra', async () => {
    const pedidoCreado = await crearPedidoMPLocal();
    const pedidoId = pedidoCreado.id;
    await devolverStockDelPedido(pedidoId, 'cancelado');
    mp.pagos['9201'] = { id: 9201, status: 'approved', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };
    await webhook(9201);
    mp.pagos['9201'] = { id: 9201, status: 'refunded', status_detail: 'refunded', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };
    await webhook(9201);

    const pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estado, 'cancelado');
    assert.equal(pedido.estadoPago, 'reembolsado');
    assert.equal(pedido.mpPagoId, '9201');
  });

  it('si otro pago queda aprobado mientras el primero está en revisión, no se pierde ninguno en silencio', async () => {
    const pedidoCreado = await crearPedidoMPLocal();
    const pedidoId = pedidoCreado.id;
    await devolverStockDelPedido(pedidoId, 'cancelado');
    mp.pagos['9301'] = { id: 9301, status: 'approved', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };
    mp.pagos['9302'] = { id: 9302, status: 'approved', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };

    await webhook(9301);
    const errores = [];
    const errorOriginal = console.error;
    console.error = (...args) => { errores.push(args.join(' ')); };
    try {
      await webhook(9302);
    } finally {
      console.error = errorOriginal;
    }

    const pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estado, 'cancelado');
    assert.equal(pedido.estadoPago, 'revision');
    assert.equal(pedido.mpPagoId, '9301');
    assert.ok(errores.some(e => e.includes('9302') && e.includes('9301')));
  });

  it('si dos cobros aprobados llegan a la vez, se conserva el primero y el segundo avisa', async () => {
    const pedidoCreado = await crearPedidoMPLocal();
    const pedidoId = pedidoCreado.id;
    // A cobra de menos y queda en revisión; B cubre el total. Si B leyó el pedido
    // antes de que A escribiera, no debe pisar esa revisión.
    mp.pagos['9401'] = { id: 9401, status: 'approved', external_reference: String(pedidoId), transaction_amount: 1, currency_id: 'PEN' };
    mp.pagos['9402'] = { id: 9402, status: 'approved', external_reference: String(pedidoId), transaction_amount: 100, currency_id: 'PEN' };

    const original = prisma.pedido.findUnique.bind(prisma.pedido);
    let liberar;
    const pausa = new Promise((resolve) => { liberar = resolve; });
    let lecturas = 0;
    prisma.pedido.findUnique = async (args) => {
      const pedido = await original(args);
      lecturas += 1;
      if (lecturas === 1) await pausa;
      return pedido;
    };

    const errores = [];
    const errorOriginal = console.error;
    console.error = (...args) => { errores.push(args.join(' ')); };
    try {
      const segundo = webhook(9402);
      const inicio = Date.now();
      while (lecturas < 1 && Date.now() - inicio < 2000) await new Promise(r => setTimeout(r, 10));
      assert.equal(lecturas, 1);
      assert.equal((await webhook(9401)).status, 200);
      liberar();
      assert.equal((await segundo).status, 200);
    } finally {
      prisma.pedido.findUnique = original;
      console.error = errorOriginal;
    }

    const pedido = await prisma.pedido.findUnique({ where: { id: pedidoId } });
    assert.equal(pedido.estado, 'pendiente');
    assert.equal(pedido.estadoPago, 'revision');
    assert.equal(pedido.mpPagoId, '9401');
    assert.ok(errores.some(e => e.includes('9402') && e.includes('9401')));
  });
});
