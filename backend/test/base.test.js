/**
 * Pruebas de la base del backend que no necesitan base de datos:
 * autenticación (JWT), respuestas de error de la app y el inicio del día en Lima.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'secreto-solo-para-tests';
process.env.NODE_ENV = 'test';

const { verifyToken, verifyAdmin, optionalToken } = await import('../src/middlewares/authMiddleware.js');
const { inicioDelDiaLima } = await import('../src/routes/stats.js');
const app = (await import('../src/app.js')).default;

// Ejecuta un middleware con req/res simulados
const ejecutar = (middleware, req) => {
  const res = {
    statusCode: 200, body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; }
  };
  let siguio = false;
  middleware({ headers: {}, cookies: {}, ...req }, res, () => { siguio = true; });
  return { res, siguio };
};

describe('authMiddleware', () => {
  const firmar = (datos, opciones = {}) => jwt.sign(datos, process.env.JWT_SECRET, { expiresIn: '15m', ...opciones });

  it('acepta un token válido en la cookie y en la cabecera Bearer', () => {
    const token = firmar({ id: 1, rol: 'cliente' });
    const porCookie = ejecutar(verifyToken, { cookies: { accessToken: token } });
    assert.equal(porCookie.siguio, true);
    const porCabecera = ejecutar(verifyToken, { headers: { authorization: `Bearer ${token}` } });
    assert.equal(porCabecera.siguio, true);
  });

  it('rechaza sin token, con "Bearer undefined", expirado o con otro algoritmo', () => {
    assert.equal(ejecutar(verifyToken, {}).res.statusCode, 401);
    assert.equal(ejecutar(verifyToken, { headers: { authorization: 'Bearer undefined' } }).res.statusCode, 401);
    const expirado = firmar({ id: 1, rol: 'admin' }, { expiresIn: -10 });
    assert.equal(ejecutar(verifyToken, { cookies: { accessToken: expirado } }).res.statusCode, 401);
    // Token sin firma (alg "none"): nunca debe aceptarse
    const sinFirma = jwt.sign({ id: 1, rol: 'admin' }, null, { algorithm: 'none' });
    assert.equal(ejecutar(verifyToken, { cookies: { accessToken: sinFirma } }).res.statusCode, 401);
  });

  it('verifyAdmin exige rol admin', () => {
    assert.equal(ejecutar(verifyAdmin, { usuario: { id: 1, rol: 'cliente' } }).res.statusCode, 403);
    assert.equal(ejecutar(verifyAdmin, { usuario: { id: 1, rol: 'admin' } }).siguio, true);
  });

  it('optionalToken deja pasar como invitado si el token falta o es inválido', () => {
    const req = { cookies: { accessToken: 'basura' } };
    const r = ejecutar((rq, rs, nx) => { optionalToken(rq, rs, nx); req.usuario = rq.usuario; }, req);
    assert.equal(r.siguio, true);
    assert.equal(req.usuario, null);
  });
});

describe('inicioDelDiaLima', () => {
  it('a las 23:30 de Lima (04:30 UTC del día siguiente) el día sigue siendo el de Lima', () => {
    assert.equal(inicioDelDiaLima(new Date('2026-12-02T04:30:00Z')).toISOString(), '2026-12-01T05:00:00.000Z');
  });
  it('a las 00:10 de Lima empieza el día nuevo', () => {
    assert.equal(inicioDelDiaLima(new Date('2026-12-02T05:10:00Z')).toISOString(), '2026-12-02T05:00:00.000Z');
  });
});

describe('app: respuestas de error', () => {
  let server;
  let base;
  before(async () => {
    server = app.listen(0);
    await new Promise(r => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => new Promise(r => server.close(r)));

  it('una ruta inexistente responde 404 en JSON', async () => {
    const res = await fetch(`${base}/api/no-existe`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'Ruta no encontrada' });
  });

  it('un JSON mal formado responde 400 (no 500)', async () => {
    const res = await fetch(`${base}/api/usuarios/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":'
    });
    assert.equal(res.status, 400);
    assert.ok((await res.json()).error);
  });

  it('una ruta de admin sin sesión responde 401', async () => {
    const res = await fetch(`${base}/api/historial`);
    assert.equal(res.status, 401);
  });

  it('/api/health responde ok', async () => {
    const res = await fetch(`${base}/api/health`);
    assert.equal((await res.json()).status, 'ok');
  });
});
