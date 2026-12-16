-- Registro de jornada (fichaje de ingreso / egreso).
-- Los empleados fichan en /fichar con un PIN de 4 dígitos. La hora la pone el
-- servidor (DEFAULT NOW()), nunca el dispositivo.
-- Los registros no se editan: una corrección es un borrado lógico (deleted_at)
-- más un registro nuevo con source = 'manual', así queda el original.

-- PIN de fichaje: 4 dígitos, único entre empleados activos (sin borrar).
ALTER TABLE employees ADD COLUMN IF NOT EXISTS attendance_pin TEXT
  CHECK (attendance_pin ~ '^[0-9]{4}$');

CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_attendance_pin
  ON employees (attendance_pin)
  WHERE deleted_at IS NULL AND attendance_pin IS NOT NULL;

-- type = 'in' (ingreso) | 'out' (egreso)
-- source = 'kiosk' (fichado en /fichar) | 'manual' (cargado por un admin)
--        | 'declared' (egreso olvidado que informa el empleado al fichar;
--          ver add_employee_attendance_declared_source.sql)
CREATE TABLE IF NOT EXISTS employee_attendance (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees (id),
  type TEXT NOT NULL CHECK (type IN ('in', 'out')),
  punched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source TEXT NOT NULL DEFAULT 'kiosk' CHECK (source IN ('kiosk', 'manual')),
  ip TEXT,
  user_agent TEXT,
  user_id INTEGER,
  username TEXT,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  deleted_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_employee_attendance_employee
  ON employee_attendance (employee_id, punched_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_employee_attendance_punched_at
  ON employee_attendance (punched_at)
  WHERE deleted_at IS NULL;
