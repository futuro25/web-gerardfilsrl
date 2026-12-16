-- Horario de trabajo de cada empleado, con fecha de vigencia.
-- Si cambia el horario se carga uno nuevo con su "vigente desde": los días
-- anteriores se siguen calculando con el horario que tenían.
--
-- days: horario por día de la semana (ISO: 1 = lunes ... 7 = domingo).
--   {"1": {"start": "08:00", "end": "17:00"}, ..., "6": null, "7": null}
--   null o ausente = día no laborable. Si end <= start, la salida es al día
--   siguiente (turno nocturno).
CREATE TABLE IF NOT EXISTS employee_schedules (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees (id),
  valid_from DATE NOT NULL,
  days JSONB NOT NULL,
  user_id INTEGER,
  username TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- Un solo horario vigente por empleado y fecha de inicio.
CREATE UNIQUE INDEX IF NOT EXISTS idx_employee_schedules_valid_from
  ON employee_schedules (employee_id, valid_from)
  WHERE deleted_at IS NULL;
