/**
 * Validación de datos de entrega y tope por producto al crear pedidos.
 * Base PostgreSQL local de pruebas (se vacía). Datos ficticios; no llama a MP, Brevo ni Resend.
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

const ENTREGA = { direccion: 'Av. Test 123', ciudad: 'Lima', telefono: '999000111' };

describe('Validaciones al crear pedido', { skip: !urlSegura && 'define TEST_DATABASE_URL (PostgreSQL local de pruebas)' }, () => {
  let server;
  let base;
  let prisma;
  let cookieAdmin;
  let productoId;
  let productoBId;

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

  const stockDe = async (id) => (await prisma.producto.findUnique({ where: { id } })).stock;
  const crear = (extra = {}, cookie) => pedir('POST', '/api/pedidos', {
    body: { items: [{ productoId, cantidad: 1 }], ...ENTREGA, ...extra },
    cookie
  });

  before(async () => {
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    process.env.JWT_SECRET = 'secreto-solo-para-tests';
    process.env.NODE_ENV = 'test';
    process.env.RESEND_API_KEY = '';
    delete process.env.BREVO_API_KEY;
    delete process.env.MERCADOPAGO_ACCESS_TOKEN;

    const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    execSync('npx prisma migrate deploy', { cwd: backendDir, env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL }, stdio: 'pipe' });

    prisma = (await import('../src/prisma.js')).default;
    const app = (await import('../src/app.js')).default;
    const bcrypt = (await import('bcrypt')).default;

    await prisma.$executeRawUnsafe(
      'TRUNCATE "Campana","ItemPedido","Pedido","HistorialCambios","RefreshToken","PasswordResetToken","MensajeContacto","Producto","Usuario" RESTART IDENTITY CASCADE'
    );

    const hash = await bcrypt.hash('Password123', 10);
    await prisma.usuario.create({ data: { nombre: 'Admin', email: 'admin-val@test.local', password: hash, rol: 'admin' } });
    await prisma.usuario.create({ data: { nombre: 'Cliente', email: 'cliente-val@test.local', password: hash } });
    productoId = (await prisma.producto.create({ data: { nombre: 'Gafa Validar', precio: '40.00', genero: 'unisex', stock: 80, color: 'Negro' } })).id;
    productoBId = (await prisma.producto.create({ data: { nombre: 'Gafa Validar B', precio: '40.00', genero: 'unisex', stock: 80, color: 'Marrón' } })).id;

    server = app.listen(0);
    await new Promise(r => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
    cookieAdmin = await login('admin-val@test.local');
  });

  after(async () => {
    if (server) await new Promise(r => server.close(r));
    if (prisma) await prisma.$disconnect();
  });

  it('rechaza dirección, ciudad o teléfono ausentes o solo espacios, sin tocar el stock', async () => {
    const antes = await stockDe(productoId);
    const casos = [
      { items: [{ productoId, cantidad: 1 }] },
      { items: [{ productoId, cantidad: 1 }], ...ENTREGA, direccion: '   ' },
      { items: [{ productoId, cantidad: 1 }], ...ENTREGA, ciudad: '  ' },
      { items: [{ productoId, cantidad: 1 }], ...ENTREGA, telefono: '   ' }
    ];
    for (const body of casos) {
      const res = await pedir('POST', '/api/pedidos', { body });
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.match(res.data.error, /dirección|ciudad|celular|fijo/i);
    }
    assert.equal(await stockDe(productoId), antes);
  });

  it('acepta invitado y cliente, WhatsApp, con móvil o fijo, y guarda el teléfono nacional', async () => {
    const cookieCliente = await login('cliente-val@test.local');
    const movil = await crear({ telefono: '+51 999 000 111' });
    assert.equal(movil.status, 201);
    assert.equal(movil.data.pedido.telefono, '999000111');
    assert.equal(movil.data.pedido.direccion, 'Av. Test 123');

    const lima = await crear({ telefono: '01 234 5678' }, cookieCliente);
    assert.equal(lima.status, 201);
    assert.equal(lima.data.pedido.telefono, '12345678');
    assert.ok(lima.data.pedido.usuarioId);

    const puno = await crear({ telefono: '+51 51 234567' });
    assert.equal(puno.status, 201);
    assert.equal(puno.data.pedido.telefono, '51234567');
  });

  it('rechaza teléfonos que no son móvil ni fijo peruano', async () => {
    const antes = await stockDe(productoId);
    for (const telefono of ['abcdefghi', '123']) {
      const res = await crear({ telefono });
      assert.equal(res.status, 400, telefono);
      assert.match(res.data.error, /celular de 9 dígitos o un fijo/);
    }
    assert.equal(await stockDe(productoId), antes);
  });

  it('agrupa líneas repetidas, aplica el máximo de 10 y descuenta stock y precio una sola vez', async () => {
    const antes = await stockDe(productoId);
    const repetido = await pedir('POST', '/api/pedidos', {
      body: {
        items: [{ productoId, cantidad: 10 }, { productoId, cantidad: 10 }],
        ...ENTREGA
      }
    });
    assert.equal(repetido.status, 400);
    assert.match(repetido.data.error, /Máximo 10 unidades/);
    assert.equal(await stockDe(productoId), antes);

    const agrupado = await pedir('POST', '/api/pedidos', {
      body: {
        items: [{ productoId, cantidad: 3 }, { productoId, cantidad: 2 }],
        ...ENTREGA
      }
    });
    assert.equal(agrupado.status, 201);
    assert.equal(agrupado.data.pedido.items.length, 1);
    assert.equal(agrupado.data.pedido.items[0].cantidad, 5);
    assert.equal(agrupado.data.pedido.total, '200');
    assert.equal(await stockDe(productoId), antes - 5);

    const dosColores = await pedir('POST', '/api/pedidos', {
      body: {
        items: [{ productoId, cantidad: 10 }, { productoId: productoBId, cantidad: 10 }],
        ...ENTREGA
      }
    });
    assert.equal(dosColores.status, 201);
    assert.equal(dosColores.data.pedido.items.length, 2);
  });

  it('un pedido antiguo sin datos de entrega sigue listándose y se puede cambiar de estado', async () => {
    const antiguo = await prisma.pedido.create({
      data: {
        total: '40.00',
        estado: 'pendiente',
        direccion: null,
        ciudad: null,
        telefono: null,
        items: { create: [{ productoId, cantidad: 1, precioUnit: '40.00', color: 'Negro' }] }
      }
    });
    await prisma.producto.update({ where: { id: productoId }, data: { stock: { decrement: 1 } } });

    const lista = await pedir('GET', '/api/pedidos/admin/todos', { cookie: cookieAdmin });
    assert.equal(lista.status, 200);
    const visto = lista.data.find(p => p.id === antiguo.id);
    assert.ok(visto);
    assert.equal(visto.direccion, null);
    assert.equal(visto.telefono, null);

    const cambio = await pedir('PUT', `/api/pedidos/admin/estado/${antiguo.id}`, {
      body: { estado: 'procesando' }, cookie: cookieAdmin
    });
    assert.equal(cambio.status, 200);
    assert.equal(cambio.data.estado, 'procesando');
  });
});
