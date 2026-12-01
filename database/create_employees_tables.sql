-- Módulo de Empleados (legajos).
-- Los archivos (imagen / PDF) se guardan en el bucket "invoices" de Cloudflare R2
-- con el prefijo "empleados/". file_key = key del archivo en R2.
-- Todos los borrados son lógicos (deleted_at), igual que el resto del sistema.

CREATE TABLE IF NOT EXISTS employees (
  id SERIAL PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  position TEXT,
  hire_date DATE NOT NULL,

  -- Baja (el empleado no se borra, queda inactivo)
  termination_date DATE,
  termination_reason TEXT,

  -- Datos personales
  dni TEXT,
  cuil TEXT,
  birth_date DATE,
  address TEXT,
  city TEXT,
  phone TEXT,
  email TEXT,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  emergency_contact_relationship TEXT,
  health_insurance TEXT,
  cbu TEXT,
  labor_agreement TEXT,
  category TEXT,
  shirt_size TEXT,
  pants_size TEXT,
  shoe_size TEXT,
  notes TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_employees_deleted_at ON employees (deleted_at);
CREATE INDEX IF NOT EXISTS idx_employees_last_name ON employees (last_name);

-- Archivos del legajo: estudios preocupacionales/periódicos/egreso y documentación.
-- kind = 'study' | 'document'
-- study_type = 'preocupacional' | 'periodico' | 'egreso' | 'otro' (solo estudios)
-- result = 'apto' | 'apto_con_observaciones' | 'no_apto' (solo estudios)
CREATE TABLE IF NOT EXISTS employee_files (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees (id),
  kind TEXT NOT NULL CHECK (kind IN ('study', 'document')),
  title TEXT,
  study_type TEXT CHECK (study_type IN ('preocupacional', 'periodico', 'egreso', 'otro')),
  result TEXT CHECK (result IN ('apto', 'apto_con_observaciones', 'no_apto')),
  file_date DATE,
  expires_at DATE,
  file_key TEXT NOT NULL,
  original_name TEXT,
  content_type TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_employee_files_employee ON employee_files (employee_id, deleted_at);

-- Libro de observaciones.
-- note_type = 'general' | 'llamado_atencion' | 'sancion' | 'felicitacion'
CREATE TABLE IF NOT EXISTS employee_notes (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees (id),
  date DATE NOT NULL,
  note_type TEXT NOT NULL DEFAULT 'general'
    CHECK (note_type IN ('general', 'llamado_atencion', 'sancion', 'felicitacion')),
  text TEXT NOT NULL,
  user_id INTEGER,
  username TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_employee_notes_employee ON employee_notes (employee_id, deleted_at);

-- Licencias / ausencias.
-- leave_type = 'enfermedad' | 'accidente' | 'vacaciones' | 'estudio' | 'familiar' | 'sin_goce' | 'otra'
CREATE TABLE IF NOT EXISTS employee_leaves (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees (id),
  leave_type TEXT NOT NULL
    CHECK (leave_type IN ('enfermedad', 'accidente', 'vacaciones', 'estudio', 'familiar', 'sin_goce', 'otra')),
  start_date DATE NOT NULL,
  end_date DATE,
  description TEXT,
  file_key TEXT,
  original_name TEXT,
  content_type TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_employee_leaves_employee ON employee_leaves (employee_id, deleted_at);
