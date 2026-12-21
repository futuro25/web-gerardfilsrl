-- Cómo se identificó el empleado al fichar en la tablet:
--   method = 'pin' (PIN de 4 dígitos, previa clave de acceso PIN_KEY)
--          | 'face' (reconocimiento facial)
-- Queda en NULL para las cargas manuales y para los fichajes anteriores a
-- este cambio. face_score es la similitud (0 a 1) con el rostro registrado.
ALTER TABLE employee_attendance ADD COLUMN IF NOT EXISTS method TEXT
  CHECK (method IN ('pin', 'face'));

ALTER TABLE employee_attendance ADD COLUMN IF NOT EXISTS face_score REAL
  CHECK (face_score BETWEEN 0 AND 1);
