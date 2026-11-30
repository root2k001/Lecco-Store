-- Motivo del estado del último pago de Mercado Pago (status_detail), p. ej. cc_rejected_high_risk

-- AlterTable
ALTER TABLE "Pedido" ADD COLUMN     "mpDetalleEstado" TEXT;
