/**
 * Carga el catálogo de muestra de `public/data.json`.
 *
 * Borra todos los productos antes de insertar. Falla si algún pedido
 * todavía referencia esos productos. Ejecutar desde `backend/`:
 *   pnpm db:seed:productos
 */
import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const prisma = new PrismaClient();
const dataPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public/data.json');

async function main() {
  console.log('Iniciando el poblado (seeding) de la base de datos...');

  if (!fs.existsSync(dataPath)) {
    console.error(' No se encontró el archivo data.json en:', dataPath);
    process.exit(1);
  }

  const fileContent = fs.readFileSync(dataPath, 'utf-8');
  const productos = JSON.parse(fileContent);

  console.log(` Se encontraron ${productos.length} productos en data.json.`);

  await prisma.producto.deleteMany({});
  console.log(' Tabla de productos vaciada antes de volver a cargarla.');

  let insertados = 0;
  for (const prod of productos) {
    await prisma.producto.create({
      data: {
        nombre: prod.name,
        precio: prod.price,
        imagen: prod.img,
        genero: prod.gender,
        // Si no tiene stock definido, le ponemos 10 por defecto para que puedas vender
        stock: prod.quantity || 10,
      }
    });
    insertados++;
  }

  console.log(` ¡Éxito! Se insertaron ${insertados} productos en PostgreSQL.`);
}

main()
  .catch((e) => {
    console.error('Error fatal al insertar los datos:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
