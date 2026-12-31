-- Pedidos de prueba: marca que solo un administrador puede cambiar.
-- Aditiva: los pedidos existentes y los nuevos quedan como reales (false).
ALTER TABLE "Pedido" ADD COLUMN "esPrueba" BOOLEAN NOT NULL DEFAULT false;
