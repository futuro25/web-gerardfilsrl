-- Facturas Ventas: tipo de comprobante (factura o nota de credito).
-- Lo usa el Libro IVA Ventas (las NC restan) y el export a ARCA (codigos 003/008/013).
ALTER TABLE deliveries
  ADD COLUMN IF NOT EXISTS document_type TEXT NOT NULL DEFAULT 'FACTURA';

ALTER TABLE deliveries
  DROP CONSTRAINT IF EXISTS deliveries_document_type_check;
ALTER TABLE deliveries
  ADD CONSTRAINT deliveries_document_type_check CHECK (document_type IN ('FACTURA', 'NC'));

COMMENT ON COLUMN deliveries.document_type IS 'FACTURA | NC (nota de credito de venta)';
COMMENT ON COLUMN deliveries.due_date IS 'Fecha de emision del comprobante (la usa el Libro IVA Ventas)';
