-- Motivo de anulación de un fichaje. Los fichajes no se borran: un admin los
-- anula (deleted_at + deleted_by + deleted_reason) desde la solapa Asistencia,
-- y siguen visibles tachados para que quede constancia.
ALTER TABLE employee_attendance ADD COLUMN IF NOT EXISTS deleted_reason TEXT;
