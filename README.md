# Lecco Store

Tienda en línea de gafas de sol: catálogo, carrito, checkout y panel de administración. El frontend es Next.js (App Router) y la API es Express con PostgreSQL y Prisma.

**Demo:** [https://lecco-eta.vercel.app](https://lecco-eta.vercel.app)

## Qué hace

- Catálogo con filtros (género, color, colección, sale, nuevos ingresos y campaña), ficha de producto y páginas de campaña con vigencia.
- Carrito, favoritos y checkout como invitado o con cuenta.
- Pago por WhatsApp o, si está configurado, Mercado Pago Checkout Pro.
- Cuentas con JWT en cookies HttpOnly, rotación de refresh token y rol de administrador.
- Panel de administración para métricas, productos, pedidos, campañas e historial de cambios.
- Correos transaccionales con Resend (bienvenida y cambio de estado del pedido).
- Newsletter y contactos de marketing con Brevo, doble opt-in y consentimiento explícito.
- Imágenes y videos de producto en Cloudinary.
- SEO de las páginas públicas: render en servidor con ISR, metadata, JSON-LD, `sitemap.xml` y `robots.txt`. El proxy de `/api` vive en `next.config.mjs`.

## Stack

| Capa | Tecnología |
| --- | --- |
| Frontend | Next.js 16.4.6 (App Router), React 19, TanStack Query 5, CSS |
| API | Node.js, Express 4, Zod, Helmet, CORS, express-rate-limit |
| Datos | PostgreSQL 16, Prisma 5 y migraciones en `backend/prisma/migrations` |
| Auth | bcrypt, jsonwebtoken, cookies HttpOnly |
| Pagos | Mercado Pago Checkout Pro (opcional; si no hay token, solo WhatsApp) |
| Correo | Resend (transaccional) y Brevo (marketing) |
| Medios | Cloudinary y Multer |
| Contenedores | Docker Compose: Postgres, API y Next.js |
| Pruebas | Vitest 5 y Testing Library en el frontend; `node:test` en la API |
| Paquetes | pnpm 12.11.2 |

En producción el frontend publicado es la demo de Vercel. Si `BACKEND_URL` no está definida, el servidor de Next apunta a `https://lecco-store-1.onrender.com`.

## Arquitectura

El cliente está en la raíz y la API en `backend/`. El navegador llama a `/api` en el mismo origen; Next reescribe esas peticiones hacia Express. Las páginas públicas precargan datos en el servidor y, si la API no responde, el cliente vuelve a pedirlos.

```
.
├── src/app/                  # Rutas del App Router
├── src/PaginaInicio/         # Inicio
├── src/PaginaCatalogo/       # Catálogo, ficha y campañas
├── src/PaginaCarrito/        # Carrito y resultado de pago
├── src/PaginaAdmin/          # Panel de administración
├── src/PaginaPerfil/         # Perfil
├── src/PaginaInformacion/    # Nosotros, privacidad y 404
├── src/Compartidos/          # Cabecera, pie, auth y ruta de admin
├── src/context/              # Auth, carrito, favoritos y toasts
├── src/lib/                  # SEO, URL del backend y precarga
├── public/                   # Estáticos y data.json de muestra
├── backend/
│   ├── server.js             # Arranque de Express
│   ├── src/routes/           # Productos, usuarios, pedidos, campañas…
│   ├── src/services/         # Mercado Pago, Brevo, Resend, Cloudinary
│   ├── src/validators/       # Esquemas Zod
│   ├── prisma/               # schema.prisma y migraciones
│   ├── scripts/              # Seeds y preparación de Brevo
│   └── test/                 # Pruebas de la API
├── docker-compose.yml
├── Dockerfile                # Frontend
└── vitest.config.js
```

Rutas de la tienda: `/`, `/Lentes`, `/Sale`, `/producto/[slug]`, `/campanas/[slug]`, `/Carrito`, `/pago/resultado`, `/perfil`, `/Nosotros`, `/privacidad` y `/admin`. `/Coleccion` redirige a `/Lentes`.

La API expone, entre otras: `/api/health`, `/api/productos`, `/api/usuarios`, `/api/pedidos`, `/api/campanas`, `/api/newsletter`, `/api/upload`, `/api/historial`, `/api/stats` y `/api/webhooks` (`/brevo` y `/mercadopago`).

## Capturas

La tienda publicada está en [lecco-eta.vercel.app](https://lecco-eta.vercel.app). El repositorio incluye la imagen de portada que usa el inicio y Open Graph:

![Portada de Lecco Store](public/portadaInicio.jpg)

No hay capturas de la interfaz versionadas. Si se añaden, van en `docs/capturas/`.

## Variables de entorno

No hay secretos en el repositorio. Copia los ejemplos y sustituye los placeholders:

```bash
cp .env.example .env
cp backend/.env.example backend/.env
```

### Frontend (`.env`)

| Variable | Uso |
| --- | --- |
| `BACKEND_URL` | URL de Express. Local: `http://localhost:3000`. Compose: `http://backend:3000`. |
| `NEXT_PUBLIC_SITE_URL` | URL pública del sitio (canónicas, Open Graph, sitemap y robots). |
| `NEXT_PUBLIC_WHATSAPP_NUMERO` | WhatsApp de la tienda, con código de país y sin signos. |

### API (`backend/.env`)

Obligatorias para arrancar en producción: `DATABASE_URL` y `JWT_SECRET`. En desarrollo el proceso avisa y sigue si faltan.

| Variable | Uso |
| --- | --- |
| `PORT`, `HOST`, `NODE_ENV` | Puerto (3000), interfaz (`0.0.0.0` en Docker) y entorno. |
| `DATABASE_URL` | PostgreSQL. En Compose el contenedor usa la base del servicio `db`. |
| `JWT_SECRET` | Firma de los JWT. Generar con `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`. |
| `FRONTEND_URL` | Orígenes CORS, separados por comas. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Subida de imágenes y videos. |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `ADMIN_EMAIL` | Correos transaccionales. `ADMIN_EMAIL` también es el usuario que `db:seed` puede promover. |
| `BREVO_API_KEY`, `BREVO_LISTA_CLIENTES_ID`, `BREVO_LISTA_NEWSLETTER_ID`, `BREVO_DOI_TEMPLATE_ID`, `BREVO_DOI_REDIRECT_URL`, `BREVO_WEBHOOK_TOKEN` | Marketing. Los IDs salen de `pnpm brevo:setup`. |
| `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`, `BACKEND_PUBLIC_URL` | Checkout Pro. Vacío: la tienda solo ofrece WhatsApp. |

Compose también acepta `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`, `BACKEND_PORT` y `FRONTEND_PORT`. Si no se definen, usa `postgres` / `postgres` / `leccostore` y los puertos 5432, 3000 y 5173. Esos valores son solo para la base local.

## Ejecución en local

Hace falta Node.js 20 (la imagen de los Dockerfiles) y pnpm 12.11.2 (`packageManager` en ambos `package.json`). Corepack lo instala.

### Docker Compose

Levanta Postgres 16, la API y Next.js. El contenedor de la API aplica las migraciones al arrancar.

```bash
cp .env.example .env
cp backend/.env.example backend/.env
# Completa al menos JWT_SECRET en backend/.env

docker compose up -d --build
# equivalente, con pnpm instalado en el host:
pnpm docker:up
```

- Tienda: [http://localhost:5173](http://localhost:5173)
- API: [http://localhost:3000/api/health](http://localhost:3000/api/health)
- Postgres: `localhost:5432`

`pnpm docker:logs` sigue los logs y `pnpm docker:down` detiene los servicios. El volumen `lecco_pgdata` conserva la base.

### Sin Docker

1. Crea una base PostgreSQL y pon su URL en `backend/.env` (`DATABASE_URL`), junto con `JWT_SECRET`.
2. API:

```bash
cd backend
pnpm install
pnpm db:migrate
pnpm dev
```

3. Frontend, en otra terminal, desde la raíz:

```bash
pnpm install
pnpm dev
```

`pnpm dev` del frontend usa el puerto 5173. `pnpm build` y `pnpm start` generan y sirven la versión de producción.

### Scripts de mantenimiento

Se ejecutan dentro de `backend/` y no forman parte del arranque ni del despliegue.

| Comando | Qué hace |
| --- | --- |
| `pnpm db:seed -- usuario@ejemplo.com` | Pasa a `admin` un usuario que ya existe. Sin argumento usa `ADMIN_EMAIL`. |
| `pnpm db:seed:productos` | Vacía `Producto` y carga `public/data.json`. Falla si hay pedidos que referencian esos productos. |
| `pnpm brevo:setup` | Revisa la cuenta de Brevo e imprime los IDs que faltan en `.env`. |
| `pnpm brevo:setup --aplicar` | Crea los atributos y listas que falten. |

## Pruebas

Frontend (Vitest, Happy DOM). No incluye `backend/`:

```bash
pnpm test
```

API (`node:test`), desde `backend/`:

```bash
pnpm test
```

Los tests de `brevoService` y de `mercadoPagoService` no llaman a los servicios reales. Las pruebas de flujo, campañas y el recorrido de pago se omiten salvo que `TEST_DATABASE_URL` apunte a un Postgres local (`localhost`, `127.0.0.1`, `db` o `host.docker.internal`): esa base se vacía en cada ejecución.

```bash
docker compose up -d db
docker exec lecco-postgres psql -U postgres -c "CREATE DATABASE lecco_test;"
TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/lecco_test" pnpm test
```
