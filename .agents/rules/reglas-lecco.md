---
trigger: always_on
---

## NO PROGRAMAR SIN CONTEXTO
- Antes de escribir código lee los archivos relevantes, revisa `git log` y entiende la arquitectura.
- Si no tienes contexto suficiente, pregunta. No asumas.

## NO REESCRIBIR ARCHIVOS COMPLETOS
- Usa Edit (reemplazo parcial), nunca Write para archivos existentes, a menos que el cambio sea >80 %.
- Cambia solo lo necesario. NO "limpies" código alrededor del cambio.
- Respeta los finales de línea de cada archivo (la mayoría son CRLF).

## VALIDAR ANTES DE DECLARAR HECHO
- Después de un cambio valida que funciona: compila, corre los tests o verifícalo en la app.
- Frontend (raíz): `pnpm lint`, `pnpm vitest run` y `pnpm build`.
- Backend (`backend/`): `pnpm test` con `TEST_DATABASE_URL` apuntando a la base de pruebas local (`lecco_test` en el PostgreSQL de `docker-compose.yml`). Los tests vacían esa base: nunca uses la de desarrollo ni la de producción.
- Lo nuevo lleva su test. El CI de GitHub (`.github/workflows/ci.yml`) repite todo en cada PR y debe quedar en verde.

## SIN CAMBIOS DE DISEÑO NO PEDIDOS
- En refactors y migraciones: cero cambios visuales. No añadas elementos visibles sin preguntar.
- Las hojas CSS globales se importan solo en `src/app/layout.jsx`, en su orden (lo verifica `src/app/arquitectura.test.jsx`).

## GIT Y DESPLIEGUE
- Trabaja en una rama propia y abre el PR contra `rama`: producción se publica desde `rama`, no desde `main`.
- Commits pequeños, uno por tema, en español (`feat(...)`, `fix(...)`, `chore(...)`).
- El repositorio es público: nunca subas `.env`, contraseñas, tokens ni cadenas de conexión.
- Migraciones de Prisma aditivas (no borrar ni renombrar columnas con datos).
- Orden para publicar: 1) migración en Neon (`prisma migrate deploy` con la URL directa, sin `-pooler`; el build de Render no migra); 2) fusionar en `rama` (Vercel despliega solo); 3) deploy manual del backend en Render.
