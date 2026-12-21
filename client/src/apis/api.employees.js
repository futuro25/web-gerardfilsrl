const BASE_URL = "/api/employees";

async function parse(res, fallback) {
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(json.error || fallback);
  return json;
}

function send(url, method, body) {
  return fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

export const fetchEmployees = async () =>
  parse(await send(BASE_URL, "GET"), "Error al cargar los empleados");

export const fetchEmployee = async (id) =>
  parse(await send(`${BASE_URL}/${id}`, "GET"), "Error al cargar el empleado");

export const createEmployee = async (body) =>
  parse(await send(BASE_URL, "POST", body), "Error al guardar");

export const updateEmployee = async ({ id, ...body }) =>
  parse(await send(`${BASE_URL}/${id}`, "PATCH", body), "Error al actualizar");

export const deleteEmployee = async (id) =>
  parse(await send(`${BASE_URL}/${id}`, "DELETE"), "Error al eliminar");

export const uploadEmployeeFile = async (file) => {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${BASE_URL}/upload`, { method: "POST", body: formData });
  return parse(res, "Error al subir el archivo");
};

export const fetchEmployeeFileUrl = async (key) =>
  parse(
    await send(`${BASE_URL}/file-url?key=${encodeURIComponent(key)}`, "GET"),
    "Error al obtener el archivo"
  );

// Archivos: kind = "study" | "document"
export const fetchEmployeeFiles = async ({ employeeId, kind }) =>
  parse(
    await send(`${BASE_URL}/${employeeId}/files?kind=${kind}`, "GET"),
    "Error al cargar los archivos"
  );

export const createEmployeeFile = async ({ employeeId, ...body }) =>
  parse(await send(`${BASE_URL}/${employeeId}/files`, "POST", body), "Error al guardar el archivo");

export const deleteEmployeeFile = async ({ employeeId, id }) =>
  parse(await send(`${BASE_URL}/${employeeId}/files/${id}`, "DELETE"), "Error al eliminar");

export const fetchEmployeeNotes = async (employeeId) =>
  parse(await send(`${BASE_URL}/${employeeId}/notes`, "GET"), "Error al cargar las observaciones");

export const createEmployeeNote = async ({ employeeId, ...body }) =>
  parse(await send(`${BASE_URL}/${employeeId}/notes`, "POST", body), "Error al guardar la observación");

export const deleteEmployeeNote = async ({ employeeId, id }) =>
  parse(await send(`${BASE_URL}/${employeeId}/notes/${id}`, "DELETE"), "Error al eliminar");

export const fetchEmployeeLeaves = async (employeeId) =>
  parse(await send(`${BASE_URL}/${employeeId}/leaves`, "GET"), "Error al cargar las licencias");

export const createEmployeeLeave = async ({ employeeId, ...body }) =>
  parse(await send(`${BASE_URL}/${employeeId}/leaves`, "POST", body), "Error al guardar la licencia");

export const deleteEmployeeLeave = async ({ employeeId, id }) =>
  parse(await send(`${BASE_URL}/${employeeId}/leaves/${id}`, "DELETE"), "Error al eliminar");

// Descarta un archivo subido que no llegó a quedar asociado a un registro.
export const discardEmployeeUpload = async (key) =>
  parse(await send(`${BASE_URL}/upload/discard`, "POST", { key }), "Error al descartar el archivo");

// Asistencia (fichajes)
// Rostro para fichar con reconocimiento facial.
export const fetchEmployeeFace = async (employeeId) =>
  parse(await send(`${BASE_URL}/${employeeId}/face`, "GET"), "Error al cargar el rostro");

export const deleteEmployeeFace = async (employeeId) =>
  parse(await send(`${BASE_URL}/${employeeId}/face`, "DELETE"), "Error al eliminar el rostro");

export const fetchEmployeeAttendance = async ({ employeeId, from, to }) =>
  parse(
    await send(`${BASE_URL}/${employeeId}/attendance?from=${from}&to=${to}`, "GET"),
    "Error al cargar la asistencia"
  );

export const createEmployeeAttendance = async ({ employeeId, ...body }) =>
  parse(await send(`${BASE_URL}/${employeeId}/attendance`, "POST", body), "Error al guardar el fichaje");

export const deleteEmployeeAttendance = async ({ employeeId, id, reason }) =>
  parse(
    await send(`${BASE_URL}/${employeeId}/attendance/${id}`, "DELETE", { reason }),
    "Error al anular el fichaje"
  );

export const fetchAttendanceReport = async ({ from, to }) =>
  parse(
    await send(`${BASE_URL}/attendance/report?from=${from}&to=${to}`, "GET"),
    "Error al cargar el reporte de horas"
  );

// Horarios
export const createEmployeeSchedule = async ({ employeeId, ...body }) =>
  parse(await send(`${BASE_URL}/${employeeId}/schedules`, "POST", body), "Error al guardar el horario");

export const deleteEmployeeSchedule = async ({ employeeId, id }) =>
  parse(await send(`${BASE_URL}/${employeeId}/schedules/${id}`, "DELETE"), "Error al eliminar el horario");
