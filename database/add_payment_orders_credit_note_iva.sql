-- Nota de crédito como forma de pago: IVA discriminado.
-- amount sigue siendo el total de la NC (lo que cancela de la factura);
-- credit_note_net + credit_note_iva = amount.
-- Estas NC se informan en el Libro IVA Compras restando crédito fiscal.

ALTER TABLE payment_orders
  ADD COLUMN IF NOT EXISTS credit_note_net NUMERIC,
  ADD COLUMN IF NOT EXISTS credit_note_iva NUMERIC;

-- NC ya cargadas sin discriminar: se asume IVA 21% sobre el total.
UPDATE payment_orders
SET credit_note_net = ROUND(amount / 1.21, 2),
    credit_note_iva = amount - ROUND(amount / 1.21, 2)
WHERE payment_method = 'NOTA DE CREDITO'
  AND credit_note_net IS NULL
  AND deleted_at IS NULL;
