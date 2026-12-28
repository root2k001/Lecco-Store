import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import prisma from '../prisma.js';
import { verifyToken } from '../middlewares/authMiddleware.js';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { registroSchema, loginSchema, perfilSchema, olvidePasswordSchema, restablecerPasswordSchema } from '../validators/auth.js';
import crypto from 'crypto';
import { enviarEmail, urlFrontend } from '../services/emailService.js';
import { plantillaBienvenida, plantillaRecuperarPassword } from '../services/emailTemplates.js';
import { sincronizarContacto } from '../services/brevoService.js';

const router = Router();

// El correo se normaliza igual que en loginSchema: si no, "ana@x.pe" y " ANA@x.pe"
// contarían como cuentas distintas y el límite se saltaría añadiendo espacios o mayúsculas
const correoNormalizado = (req) => (typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '');
const MENSAJE_LOGIN = { error: 'Demasiados intentos de inicio de sesión. Intenta de nuevo más tarde.' };

// Límite por combinación de IP y correo
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: MENSAJE_LOGIN,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}_${correoNormalizado(req)}`
});

// Tope por cuenta aunque se repartan los intentos entre muchas IP. Solo cuentan los fallidos.
const loginCuentaLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  message: MENSAJE_LOGIN,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `cuenta_${correoNormalizado(req)}`
});

// Perfil: evita adivinar la contraseña actual desde una sesión abierta
const perfilLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: 'Demasiados cambios en poco tiempo. Intenta de nuevo más tarde.' },
  keyGenerator: (req) => `perfil_${req.usuario.id}`
});

const registroLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hora
  max: 5,
  message: { error: "Demasiados registros desde esta IP. Intenta de nuevo en 1 hora." }
});

// Helper para opciones de cookies seguras
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict', // Protege contra ataques CSRF
};

const SALT_ROUNDS = 10;
const ACCESS_TOKEN_MS = 15 * 60 * 1000;            // 15 minutos
const REFRESH_TOKEN_MS = 7 * 24 * 60 * 60 * 1000;  // 7 días
// Cubre /refresh y /logout: con la ruta antigua, cerrar sesión no recibía la cookie
// y el refresh token seguía siendo válido en la BD
const RUTA_REFRESH = '/api/usuarios';
const RUTA_REFRESH_ANTIGUA = '/api/usuarios/refresh';

// Hash de relleno: si el email no existe se compara igual, para que el tiempo de respuesta
// no revele qué correos están registrados
const HASH_RELLENO = bcrypt.hashSync('lecco-relleno', SALT_ROUNDS);

// Email único: la carrera entre dos registros simultáneos la resuelve la BD (P2002)
const EMAIL_DUPLICADO = 'P2002';

const firmarAccessToken = (usuario) =>
  jwt.sign({ id: usuario.id, rol: usuario.rol }, process.env.JWT_SECRET, { expiresIn: '15m', algorithm: 'HS256' });

const enviarCookiesSesion = (res, accessToken, refreshToken) => {
  res.cookie('accessToken', accessToken, { ...cookieOptions, maxAge: ACCESS_TOKEN_MS });
  res.cookie('refreshToken', refreshToken, { ...cookieOptions, maxAge: REFRESH_TOKEN_MS, path: RUTA_REFRESH });
  res.clearCookie('refreshToken', { ...cookieOptions, path: RUTA_REFRESH_ANTIGUA });
};

const borrarCookiesSesion = (res) => {
  res.clearCookie('accessToken', cookieOptions);
  res.clearCookie('refreshToken', { ...cookieOptions, path: RUTA_REFRESH });
  res.clearCookie('refreshToken', { ...cookieOptions, path: RUTA_REFRESH_ANTIGUA });
};

// Registro de usuario
router.post('/registro', registroLimiter, async (req, res) => {
  try {
    // 1. Validar esquema con Zod
    const result = registroSchema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({ error: result.error.issues[0]?.message || 'Datos inválidos' });
    }

    const { nombre, email, password, aceptaMarketing = false } = result.data;

    // 2. Verificar si el correo ya existe
    const usuarioExistente = await prisma.usuario.findUnique({
      where: { email }
    });

    if (usuarioExistente) {
      return res.status(400).json({ error: 'El correo electrónico ya está registrado' });
    }

    // 3. Encriptar la contraseña (seguridad)
    const passwordEncriptada = await bcrypt.hash(password, SALT_ROUNDS);

    // 4. Guardar en la base de datos
    const nuevoUsuario = await prisma.usuario.create({
      data: {
        nombre,
        email,
        password: passwordEncriptada,
        aceptaMarketing,
        consentimientoEn: aceptaMarketing ? new Date() : null
      }
    });

    // Brevo (fire-and-forget): lista Clientes y, solo con consentimiento, Newsletter
    sincronizarContacto({ email, nombre, origen: 'registro', enNewsletter: aceptaMarketing || undefined });

    // 5. Enviar email de bienvenida (fire-and-forget, no bloquea el registro)
    enviarEmail({
      to: email,
      subject: '¡Bienvenido/a a Lecco Store! 🎉',
      html: plantillaBienvenida({ nombre })
    });

    // 6. Devolver éxito sin exponer la contraseña
    res.status(201).json({
      message: 'Usuario registrado exitosamente',
      usuario: { id: nuevoUsuario.id, nombre: nuevoUsuario.nombre, email: nuevoUsuario.email, rol: nuevoUsuario.rol, aceptaMarketing: nuevoUsuario.aceptaMarketing }
    });
  } catch (error) {
    if (error.code === EMAIL_DUPLICADO) {
      return res.status(400).json({ error: 'El correo electrónico ya está registrado' });
    }
    console.error(error);
    res.status(500).json({ error: 'Hubo un error al registrar el usuario' });
  }
});

// Inicio de sesión (Login)
router.post('/login', loginLimiter, loginCuentaLimiter, async (req, res) => {
  try {
    const result = loginSchema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({ error: result.error.issues[0]?.message || 'Datos inválidos' });
    }

    const { email, password } = result.data;

    const usuario = await prisma.usuario.findUnique({ where: { email } });

    // Se compara siempre (con un hash de relleno si no existe el usuario) y el mensaje es ambiguo
    const passwordValida = await bcrypt.compare(password, usuario?.password ?? HASH_RELLENO);
    if (!usuario || !passwordValida) {
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
    }

    // Access Token de vida corta y Refresh Token (UUID) guardado en BD
    const accessToken = firmarAccessToken(usuario);
    const refreshTokenId = crypto.randomUUID();

    await prisma.$transaction([
      // Limpieza: las sesiones caducadas del usuario ya no sirven
      prisma.refreshToken.deleteMany({ where: { usuarioId: usuario.id, expiraEn: { lt: new Date() } } }),
      prisma.refreshToken.create({
        data: {
          token: refreshTokenId,
          usuarioId: usuario.id,
          expiraEn: new Date(Date.now() + REFRESH_TOKEN_MS)
        }
      })
    ]);

    // Enviar tokens como HttpOnly cookies
    enviarCookiesSesion(res, accessToken, refreshTokenId);

    res.json({
      message: 'Inicio de sesión exitoso',
      usuario: { id: usuario.id, nombre: usuario.nombre, email: usuario.email, rol: usuario.rol, aceptaMarketing: usuario.aceptaMarketing }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Hubo un error al iniciar sesión' });
  }
});

// Refrescar token
router.post('/refresh', async (req, res) => {
  const { refreshToken } = req.cookies;

  if (!refreshToken) {
    return res.status(401).json({ error: 'No autorizado. Se requiere iniciar sesión.' });
  }

  try {
    const storedToken = await prisma.refreshToken.findUnique({
      where: { token: refreshToken },
      include: { usuario: true }
    });

    if (!storedToken) {
      borrarCookiesSesion(res);
      return res.status(403).json({ error: 'Refresh token inválido' });
    }

    if (new Date() > storedToken.expiraEn) {
      await prisma.refreshToken.deleteMany({ where: { id: storedToken.id } });
      borrarCookiesSesion(res);
      return res.status(403).json({ error: 'Refresh token expirado' });
    }

    // Generar nuevos tokens (Rotación)
    const newAccessToken = firmarAccessToken(storedToken.usuario);
    const newRefreshTokenId = crypto.randomUUID();

    // Actualizar en la base de datos de forma segura sin lanzar P2025
    await prisma.$transaction([
      prisma.refreshToken.deleteMany({ where: { id: storedToken.id } }),
      prisma.refreshToken.create({
        data: {
          token: newRefreshTokenId,
          usuarioId: storedToken.usuarioId,
          expiraEn: new Date(Date.now() + REFRESH_TOKEN_MS)
        }
      })
    ]);

    enviarCookiesSesion(res, newAccessToken, newRefreshTokenId);

    res.json({ message: 'Token renovado exitosamente' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Hubo un error al renovar el token' });
  }
});


// Obtener datos del usuario logueado (basado en Cookie)
router.get('/me', verifyToken, async (req, res) => {
  try {
    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
      select: { id: true, nombre: true, email: true, rol: true, aceptaMarketing: true } // Excluimos password explícitamente
    });

    if (!usuario) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    res.json({ usuario });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener los datos del usuario' });
  }
});

// Cerrar sesión
router.post('/logout', async (req, res) => {
  const { refreshToken } = req.cookies;

  if (refreshToken) {
    try {
      await prisma.refreshToken.deleteMany({ where: { token: refreshToken } });
    } catch (e) {
      console.error('Error al borrar refresh token en logout', e);
    }
  }

  borrarCookiesSesion(res);
  res.json({ message: 'Sesión cerrada exitosamente' });
});

// Actualizar perfil de usuario (Ruta protegida)
router.put('/perfil', verifyToken, perfilLimiter, async (req, res) => {
  const usuarioId = req.usuario.id;

  try {
    const result = perfilSchema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({ error: result.error.issues[0]?.message || 'Datos inválidos' });
    }

    const { nombre, email, password, passwordActual, aceptaMarketing } = result.data;
    const dataToUpdate = {};

    const usuarioActual = await prisma.usuario.findUnique({ where: { id: usuarioId } });
    if (!usuarioActual) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    // Correo y contraseña dan el control de la cuenta: se confirma con la contraseña actual
    const cambiaAcceso = Boolean(password) || (email !== undefined && email !== usuarioActual.email.toLowerCase());
    if (cambiaAcceso) {
      if (!passwordActual) {
        return res.status(400).json({ error: 'Escribe tu contraseña actual para cambiar el correo o la contraseña.' });
      }
      if (!(await bcrypt.compare(passwordActual, usuarioActual.password))) {
        return res.status(400).json({ error: 'La contraseña actual no es correcta.' });
      }
    }

    // Cambio de consentimiento de marketing (se guarda la fecha al aceptarlo)
    if (aceptaMarketing !== undefined) {
      dataToUpdate.aceptaMarketing = aceptaMarketing;
      dataToUpdate.consentimientoEn = aceptaMarketing ? new Date() : null;
    }

    if (nombre) dataToUpdate.nombre = nombre;
    if (email) dataToUpdate.email = email;

    if (password) {
      dataToUpdate.password = await bcrypt.hash(password, SALT_ROUNDS);
    }

    if (email) {
      const emailExistente = await prisma.usuario.findFirst({
        where: { email, id: { not: usuarioId } }
      });
      if (emailExistente) {
        return res.status(400).json({ error: 'El correo electrónico ya está en uso por otra cuenta' });
      }
    }

    const usuarioActualizado = await prisma.usuario.update({
      where: { id: usuarioId },
      data: dataToUpdate
    });

    // Contraseña nueva: se cierran las demás sesiones y esta continúa con tokens nuevos
    if (password) {
      const refreshTokenId = crypto.randomUUID();
      await prisma.$transaction([
        prisma.refreshToken.deleteMany({ where: { usuarioId } }),
        prisma.refreshToken.create({
          data: { token: refreshTokenId, usuarioId, expiraEn: new Date(Date.now() + REFRESH_TOKEN_MS) }
        })
      ]);
      enviarCookiesSesion(res, firmarAccessToken(usuarioActualizado), refreshTokenId);
    }

    // Brevo (fire-and-forget): nombre y, si cambió, la suscripción a la Newsletter
    sincronizarContacto({
      email: usuarioActualizado.email,
      nombre: usuarioActualizado.nombre,
      enNewsletter: aceptaMarketing
    });

    res.json({
      message: 'Perfil actualizado exitosamente',
      usuario: {
        id: usuarioActualizado.id,
        nombre: usuarioActualizado.nombre,
        email: usuarioActualizado.email,
        rol: usuarioActualizado.rol,
        aceptaMarketing: usuarioActualizado.aceptaMarketing
      }
    });
  } catch (error) {
    if (error.code === EMAIL_DUPLICADO) {
      return res.status(400).json({ error: 'El correo electrónico ya está en uso por otra cuenta' });
    }
    console.error('Error actualizando perfil:', error);
    res.status(500).json({ error: 'Hubo un error al actualizar el perfil' });
  }
});

// --- Recuperar contraseña ---
const RESET_MINUTOS = 60;
const MENSAJE_OLVIDE = 'Si el correo está registrado, te enviamos un enlace para crear una nueva contraseña.';
// En la BD solo se guarda el hash del token: una filtración de la tabla no permite usarlos
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const olvideLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { error: 'Demasiadas solicitudes. Intenta de nuevo en 1 hora.' }
});

// Intentos de usar un enlace: más margen (errores al escribir la contraseña), pero limitado
const restablecerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Demasiados intentos. Intenta de nuevo más tarde.' }
});

// Pide el enlace. Responde siempre igual para no revelar qué correos están registrados.
router.post('/olvide-password', olvideLimiter, async (req, res) => {
  const result = olvidePasswordSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ error: result.error.issues[0]?.message || 'Datos inválidos' });
  }
  try {
    const usuario = await prisma.usuario.findUnique({ where: { email: result.data.email } });
    if (usuario) {
      const token = crypto.randomBytes(32).toString('hex');
      // Un solo enlace válido a la vez: los anteriores se invalidan
      await prisma.$transaction([
        prisma.passwordResetToken.deleteMany({ where: { usuarioId: usuario.id } }),
        prisma.passwordResetToken.create({
          data: { token: hashToken(token), usuarioId: usuario.id, expiraEn: new Date(Date.now() + RESET_MINUTOS * 60 * 1000) }
        })
      ]);
      enviarEmail({
        to: usuario.email,
        subject: 'Restablece tu contraseña de Lecco Store',
        html: plantillaRecuperarPassword({
          nombre: usuario.nombre,
          enlace: `${urlFrontend()}/restablecer-password?token=${token}`,
          minutos: RESET_MINUTOS
        })
      });
    }
    res.json({ message: MENSAJE_OLVIDE });
  } catch (error) {
    console.error('Error en olvide-password:', error);
    res.status(500).json({ error: 'No se pudo procesar la solicitud' });
  }
});

// Crea la nueva contraseña con el enlace del correo (un solo uso). Cierra todas las sesiones.
router.post('/restablecer-password', restablecerLimiter, async (req, res) => {
  const result = restablecerPasswordSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ error: result.error.issues[0]?.message || 'Datos inválidos' });
  }
  try {
    const registro = await prisma.passwordResetToken.findUnique({ where: { token: hashToken(result.data.token) } });
    if (!registro || registro.expiraEn < new Date()) {
      if (registro) await prisma.passwordResetToken.deleteMany({ where: { id: registro.id } });
      return res.status(400).json({ error: 'El enlace no es válido o ha caducado. Solicita uno nuevo.' });
    }
    const password = await bcrypt.hash(result.data.password, SALT_ROUNDS);
    await prisma.$transaction([
      prisma.usuario.update({ where: { id: registro.usuarioId }, data: { password } }),
      prisma.passwordResetToken.deleteMany({ where: { usuarioId: registro.usuarioId } }),
      prisma.refreshToken.deleteMany({ where: { usuarioId: registro.usuarioId } })
    ]);
    res.json({ message: 'Contraseña actualizada. Ya puedes iniciar sesión.' });
  } catch (error) {
    console.error('Error en restablecer-password:', error);
    res.status(500).json({ error: 'No se pudo restablecer la contraseña' });
  }
});

export default router;
