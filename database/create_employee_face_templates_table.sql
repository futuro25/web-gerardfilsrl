-- Fichaje con reconocimiento facial (pantalla /fichar).
-- Cada empleado tiene a lo sumo un rostro activo: varias capturas de su cara
-- convertidas en "descriptores" (1024 números cada una, modelo faceres de
-- @vladmandic/human). No se guarda la imagen acá: la foto del registro queda
-- en el legajo (employee_files) y se referencia con photo_file_id.
-- Registrar de nuevo un rostro da de baja el anterior (deleted_at) y crea uno
-- nuevo. El administrador puede eliminarlo desde la solapa Asistencia.

CREATE TABLE IF NOT EXISTS employee_face_templates (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees (id),
  -- [[1024 números], [1024 números], ...] una entrada por captura
  descriptors JSONB NOT NULL CHECK (jsonb_typeof(descriptors) = 'array'),
  samples INTEGER NOT NULL CHECK (samples > 0),
  model TEXT NOT NULL DEFAULT 'human-faceres',
  photo_file_id INTEGER REFERENCES employee_files (id),
  ip TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ,
  deleted_by TEXT
);

-- Un solo rostro activo por empleado.
CREATE UNIQUE INDEX IF NOT EXISTS idx_employee_face_templates_active
  ON employee_face_templates (employee_id)
  WHERE deleted_at IS NULL;
