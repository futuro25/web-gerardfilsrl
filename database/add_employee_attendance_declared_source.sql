-- Egreso declarado: cuando un empleado se olvidó de fichar la salida, al fichar
-- el ingreso siguiente puede informar a qué hora salió. Ese egreso no es un
-- fichaje real, así que se guarda con source = 'declared' para distinguirlo.
ALTER TABLE employee_attendance DROP CONSTRAINT IF EXISTS employee_attendance_source_check;
ALTER TABLE employee_attendance ADD CONSTRAINT employee_attendance_source_check
  CHECK (source IN ('kiosk', 'manual', 'declared'));
