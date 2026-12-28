import jwt from 'jsonwebtoken';

// Solo se aceptan tokens firmados con HS256 (el algoritmo con el que se emiten en /login y /refresh)
const OPCIONES_JWT = { algorithms: ['HS256'] };

// El token llega en la cookie HttpOnly o, como respaldo, en la cabecera Authorization: Bearer
const leerToken = (req) => {
  const token = req.cookies?.accessToken;
  if (token) return token;
  const auth = req.headers?.authorization;
  if (!auth?.startsWith('Bearer ')) return null;
  const bearer = auth.slice(7).trim();
  return bearer && bearer !== 'undefined' && bearer !== 'null' ? bearer : null;
};

// Devuelve { id, rol } si el token es válido; null si falta, expiró o fue alterado
const verificarToken = (token) => {
  try {
    return jwt.verify(token, process.env.JWT_SECRET, OPCIONES_JWT);
  } catch {
    return null;
  }
};

// Middleware para verificar que el usuario tenga un token válido
export const verifyToken = (req, res, next) => {
  const token = leerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'No autorizado. Se requiere iniciar sesión.' });
  }

  const usuario = verificarToken(token);
  if (!usuario) {
    return res.status(401).json({ error: 'Sesión expirada o inválida. Vuelve a iniciar sesión.' });
  }

  req.usuario = usuario; // { id, rol } para que la ruta lo use
  next();
};

// Middleware para verificar que el usuario tenga rol de administrador
export const verifyAdmin = (req, res, next) => {
  if (!req.usuario) {
    return res.status(401).json({ error: 'Usuario no autenticado' });
  }

  if (req.usuario.rol !== 'admin') {
    return res.status(403).json({ error: 'Acceso denegado. Se requieren permisos de administrador' });
  }

  next();
};

// Middleware OPCIONAL: intenta leer el token pero no bloquea si no existe (para checkout de invitados)
export const optionalToken = (req, res, next) => {
  const token = leerToken(req);
  // Sin token, o con uno inválido/expirado: se continúa como invitado
  req.usuario = token ? verificarToken(token) : null;
  next();
};
