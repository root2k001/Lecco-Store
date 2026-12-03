---
trigger: model_decision

description: Arquitectura y versiones del stack de Lecco-Store. Leer antes de instalar paquetes, crear rutas o modificar Prisma.
---
## 1. Frontend (Cliente)

El cliente está desarrollado con **Next.js (App Router)** para SEO: las páginas públicas se renderizan en el servidor (SSR/ISR) y el resto de la interfaz son componentes cliente con gestión de estado modular.

* **Core & UI:**
  * **React (`^19.2.0`)** y **React DOM (`^19.2.0`)**: Biblioteca principal para la construcción de la interfaz de usuario.
  * **CSS Modules / CSS Vanilla**: Estilizado encapsulado por componente (`.module.css` y `.css`). Las hojas globales se importan en `src/app/layout.jsx` en un orden fijo (el mismo que tenía Vite); una hoja global nueva debe añadirse ahí (lo verifica `src/app/arquitectura.test.jsx`).
* **Enrutamiento y Estado:**
  * **Next.js (`16.4.6`) App Router**: rutas en `src/app/` (`page.jsx` por URL), `next/link` y `next/navigation`. Páginas de servidor con `metadata`/`generateMetadata`, `sitemap.js` y `robots.js`. Fichas indexables en `/producto/[id]-[slug]`. Protección de admin con `RutaAdmin`.
  * **Componentes cliente**: los que usan hooks llevan `'use client'`. `localStorage` solo tras montar (`src/lib/useEstadoPersistente.js`) para no romper la hidratación.
  * **TanStack React Query (`^5.103.1`)**: Gestión de caché y peticiones asíncronas. El servidor precarga con las mismas `queryKey` (`src/lib/precarga.js`) y se hidrata con `HydrationBoundary`.
  * **React Context API**: Estado global dividido por dominio (`AuthContext`, `CarritoContext`, `FavoritosContext`, `ToastContext`).
* **Bundler y Herramientas de Desarrollo:**
  * **Next.js (Turbopack)**: `pnpm dev` / `pnpm build` / `pnpm start` (puerto 5173). El proxy `/api` al backend está en `next.config.mjs` (`BACKEND_URL`).
  * **Vite + `@vitejs/plugin-react`**: solo como base de Vitest para los tests.
  * **ESLint (`^9.39.1`)**: Análisis estático y linting del código.
  * **Stylelint (`^18.1.0`)** + `stylelint-config-recommended`: lint de CSS (solo errores reales: propiedades inválidas o duplicadas, selectores repetidos, bloques vacíos). `pnpm lint` ejecuta ESLint y Stylelint.
* **Testing (frontend):**
  * **Vitest (`^5.0.3`)**: Framework de pruebas unitarias.
  * **Testing Library (`@testing-library/react`, `jest-dom`, `user-event`)** + **Happy DOM (`^21.0.4`)**: Simulación del DOM y pruebas de componentes.



## 2. Backend (Servidor y API REST)

El servidor está construido en Node.js siguiendo una arquitectura RESTful modular y desacoplada.

* **Entorno y Framework:**
  * **Node.js** (con soporte nativo de **ES Modules**, `"type": "module"`).
  * **Express (`^4.22.3`)**: Framework principal para la definición de rutas y middlewares de la API REST.
* **ORM y Base de Datos:**
  * **PostgreSQL** (alojado en **Neon DB**): Base de datos relacional en la nube con soporte para tipos nativos como arreglos (`text[]`) y decimales de precisión (`numeric`).
  * **Prisma ORM (`^5.14.0` / `5.22.0`)** y **`@prisma/client`**: Modelado de datos (`schema.prisma`), migraciones versionadas y consultas tipadas.
* **Seguridad y Validación:**
  * **Zod (`^4.6.7`)**: Validación estricta de esquemas de entrada en los endpoints (`crearProductoSchema`, `actualizarProductoSchema`, etc.).
  * **JSON Web Token (`jsonwebtoken` `^9.0.3`)** + **Cookie Parser (`^1.4.7`)**: Autenticación y manejo de sesiones mediante tokens JWT y cookies HTTP.
  * **Bcrypt (`^6.0.0`)**: Encriptación (hashing) de contraseñas.
  * **Helmet (`^8.3.0`)**: Protección de cabeceras HTTP.
  * **CORS (`^2.8.6`)**: Control de acceso entre orígenes (Frontend/Backend).
  * **Express Rate Limit (`^8.7.5`)**: Protección contra fuerza bruta y spam en rutas públicas (como el formulario de contacto).
* **Servicios Externos y Multimedia:**
  * **Cloudinary (`^2.10.0`)** + **Multer (`^2.5.0`)**: Procesamiento y almacenamiento en la nube de imágenes y videos de productos.
  * **Resend (`^6.14.0`)**: Envío de correos electrónicos transaccionales vía API HTTP.
  * **Dotenv (`^16.4.5`)**: Gestión de variables de entorno.
  * **Mercado Pago** (API REST con `fetch`, sin SDK): Checkout Pro y webhook de pagos (`mercadoPagoService.js`, `pagosPedido.js`).
  * **Brevo** (API REST con `fetch`): contactos y newsletter con consentimiento de marketing.
  * **Sentry (`@sentry/nextjs` y `@sentry/node` `11.12.0`)**: errores y trazas de frontend y backend.
* **Testing (backend):**
  * **`node:test`** (nativo) contra un PostgreSQL real de pruebas (`TEST_DATABASE_URL`), más `pnpm audit --prod`.



## 3. Gestión de Paquetes, Control de Versiones y Despliegue

* **Gestor de Paquetes:**
  * **pnpm (`v12.11.2`)**: Estandarizado tanto en la raíz (Frontend) como en `/backend` mediante `pnpm-lock.yaml` y `pnpm-workspace.yaml`.
* **Control de Versiones:**
  * **Git / GitHub**: Flujo de trabajo basado en ramas; producción se publica desde `rama`.
  * **GitHub Actions** (`.github/workflows/ci.yml`): lint, tests y build del frontend; audit y tests del backend con PostgreSQL. Corre en cada PR y en cada push a `rama`/`main`.
* **Entorno local:**
  * **Docker Compose** (`docker-compose.yml`): PostgreSQL, backend (:3000) y frontend (:5173).
* **Infraestructura y Despliegue (Cloud):**
  * **Vercel**: Alojamiento del Frontend Next.js (proxy de API en `next.config.mjs`; variables `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_WHATSAPP_NUMERO` y opcional `BACKEND_URL`).
  * **Render**: Alojamiento del servidor Backend en Node.js (deploy manual; el build no aplica migraciones).
  * **Neon**: Base de datos PostgreSQL Serverless con soporte para *branching* y recuperación *Point-in-Time*.