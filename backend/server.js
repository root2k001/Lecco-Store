import dns from 'dns';
// Render no soporta IPv6 saliente — forzamos IPv4 para SMTP y otras conexiones externas
dns.setDefaultResultOrder('ipv4first');

import 'dotenv/config';
import app from './src/app.js';
import prisma from './src/prisma.js';
import { iniciarLimpiezaPedidos } from './src/services/pedidosCaducados.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

// Verificación de variables de entorno críticas
const requiredEnvVars = ['DATABASE_URL', 'JWT_SECRET'];
const missingVars = requiredEnvVars.filter((key) => !process.env[key]);
if (missingVars.length > 0) {
  console.warn(`[Config] ⚠️ Advertencia: Variables de entorno críticas ausentes: ${missingVars.join(', ')}`);
  if (process.env.NODE_ENV === 'production') {
    console.error('[Config]  Abortando: En producción se requieren todas las variables críticas.');
    process.exit(1);
  }
}

const server = app.listen(PORT, HOST, () => {
  const displayHost = HOST === '0.0.0.0' ? 'localhost' : HOST;
  console.log(` Servidor corriendo en http://${displayHost}:${PORT} (Escuchando en ${HOST}:${PORT})`);
  // Libera el stock de pedidos de Mercado Pago que nunca se pagaron
  iniciarLimpiezaPedidos();
});

// Apagado ordenado: Render envía SIGTERM en cada deploy. Se dejan terminar las peticiones
// en curso (p. ej. un webhook de pago) y se cierran las conexiones a la base de datos.
const apagar = (senal) => {
  console.log(`[Servidor] ${senal} recibido: cerrando...`);
  server.close(async () => {
    await prisma.$disconnect().catch(() => {});
    process.exit(0);
  });
  // Si algo queda colgado, no bloquear el deploy
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', () => apagar('SIGTERM'));
process.on('SIGINT', () => apagar('SIGINT'));
