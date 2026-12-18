-- Conciliacion bancaria: decisiones tomadas desde la pagina /conciliacion.
--
-- Los extractos viven en data/bank_statements/*.json (validados: saldo inicial
-- + movimientos = saldo final). Cada linea se identifica como
-- "<archivo>#<indice>", por ejemplo "galicia_2026-03#12".
-- Los registros del sistema se identifican como "OP:<payment_orders.id>" o
-- "MOV:<account_movements.id>".
--
-- Cada fila es una decision. Las que modifican datos (baja, ajuste, alta)
-- guardan en `changes` la copia previa de cada fila tocada, para poder
-- deshacerlas. Deshacer no borra la decision: marca undone_at.
CREATE TABLE IF NOT EXISTS bank_reconciliation_decisions (
  id BIGSERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  user_id INTEGER REFERENCES users (id),
  username TEXT,
  action TEXT NOT NULL,
  bank TEXT,
  line_keys TEXT[] NOT NULL DEFAULT '{}',
  record_keys TEXT[] NOT NULL DEFAULT '{}',
  note TEXT,
  changes JSONB,
  undone_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_bank_recon_decisions_active
  ON bank_reconciliation_decisions (created_at DESC)
  WHERE undone_at IS NULL;

COMMENT ON TABLE bank_reconciliation_decisions IS 'Decisiones de conciliacion bancaria tomadas desde /conciliacion';
COMMENT ON COLUMN bank_reconciliation_decisions.action IS 'link | accept_diff | keep_both | ignore_line | pending | drop | fix | create';
COMMENT ON COLUMN bank_reconciliation_decisions.line_keys IS 'Lineas del extracto: <archivo>#<indice>';
COMMENT ON COLUMN bank_reconciliation_decisions.record_keys IS 'Registros del sistema: OP:<id> o MOV:<id>';
COMMENT ON COLUMN bank_reconciliation_decisions.changes IS 'Filas modificadas: [{table, id, before}] (before null = fila creada). Sirve para deshacer';
