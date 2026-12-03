-- Cupones: mínimo de productos (unidades) para poder usarlos.
-- Aditiva: los cupones existentes quedan sin mínimo (NULL).
ALTER TABLE "Cupon" ADD COLUMN "minimoProductos" INTEGER;
