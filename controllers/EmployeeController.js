"use strict";

const self = {};
const supabase = require("./db");
const r2 = require("../services/r2");

// Legajos de empleados. Contienen datos personales y médicos, así que todas las
// rutas exigen un usuario ADMIN (ver requireAdmin).

const FILE_PREFIX = "empleados/";

const EMPLOYEE_FIELDS = [
  "first_name",
  "last_name",
  "position",
  "hire_date",
  "termination_date",
  "termination_reason",
  "dni",
  "cuil",
  "birth_date",
  "address",
  "city",
  "phone",
  "email",
  "emergency_contact_name",
  "emergency_contact_phone",
  "emergency_contact_relationship",
  "health_insurance",
  "cbu",
  "labor_agreement",
  "category",
  "shirt_size",
  "pants_size",
  "shoe_size",
  "notes",
  "attendance_pin",
];

const DATE_FIELDS = ["hire_date", "termination_date", "birth_date"];

const FILE_KINDS = ["study", "document"];
const STUDY_TYPES = ["preocupacional", "periodico", "egreso", "otro"];
const STUDY_RESULTS = ["apto", "apto_con_observaciones", "no_apto"];
const NOTE_TYPES = ["general", "llamado_atencion", "sancion", "felicitacion"];
const LEAVE_TYPES = [
  "enfermedad",
  "accidente",
  "vacaciones",
  "estudio",
  "familiar",
  "sin_goce",
  "otra",
];

function cleanText(value) {
  const v = String(value ?? "").trim();
  return v || null;
}

function cleanDate(value) {
  const v = cleanText(value);
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

function pickEnum(value, allowed) {
  const v = cleanText(value);
  return v && allowed.includes(v) ? v : null;
}

function fail(res, e, label) {
  console.error(`${label} error:`, e.message);
  return res.status(e.status || 500).json({ error: e.message });
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// Borrado del archivo en R2. Si falla no frena la operación: como mucho queda
// un archivo huérfano en el bucket.
async function removeFile(key) {
  if (!key || !key.startsWith(FILE_PREFIX)) return;
  try {
    await r2.deleteObject(key);
  } catch (e) {
    console.error("employee file delete error:", key, e.message);
  }
}

async function isFileReferenced(key) {
  const [{ count: filesCount, error: e1 }, { count: leavesCount, error: e2 }] =
    await Promise.all([
      supabase
        .from("employee_files")
        .select("id", { count: "exact", head: true })
        .eq("file_key", key)
        .is("deleted_at", null),
      supabase
        .from("employee_leaves")
        .select("id", { count: "exact", head: true })
        .eq("file_key", key)
        .is("deleted_at", null),
    ]);
  if (e1) throw e1;
  if (e2) throw e2;
  return Boolean(filesCount || leavesCount);
}

// Borra un archivo recién subido que no quedó asociado a ningún registro.
// Nunca toca archivos que estén en uso por un estudio, documento o licencia.
async function removeUnreferencedFile(key) {
  if (!key || !key.startsWith(FILE_PREFIX)) return false;
  try {
    if (await isFileReferenced(key)) return false;
  } catch (e) {
    console.error("employee file reference check error:", key, e.message);
    return false;
  }
  await removeFile(key);
  return true;
}

// La API no tiene autenticación propia: el cliente manda x-user-id en cada
// request (ver client/src/utils/apiIdentity.js). Verificamos que ese usuario
// exista y sea ADMIN para no exponer los legajos a cualquier usuario.
const EMPLOYEES_EXTRA_USERS = ["cmastronardi"];

self.requireAdmin = async (req, res, next) => {
  try {
    const userId = parseInt(req.headers["x-user-id"], 10);
    if (!Number.isInteger(userId)) {
      return res.status(403).json({ error: "No tenés acceso a Empleados" });
    }
    const { data, error } = await supabase
      .from("users")
      .select("id, type, username")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw error;
    // ADMIN, o usuarios con acceso puntual a Empleados (Christian Mastronardi).
    const allowed =
      data && (data.type === "ADMIN" || EMPLOYEES_EXTRA_USERS.includes(data.username));
    if (!allowed) {
      return res.status(403).json({ error: "No tenés acceso a Empleados" });
    }
    next();
  } catch (e) {
    return fail(res, e, "employees requireAdmin");
  }
};

// El PIN de fichaje es único entre empleados activos (índice único en la base).
function pinConflict(error) {
  if (error?.code === "23505" && String(error.message).includes("attendance_pin")) {
    return httpError(409, "Ese PIN de fichaje ya lo tiene otro empleado");
  }
  return error;
}

function buildEmployeeRow(body) {
  const row = {};
  EMPLOYEE_FIELDS.forEach((field) => {
    if (body[field] === undefined) return;
    row[field] = DATE_FIELDS.includes(field)
      ? cleanDate(body[field])
      : cleanText(body[field]);
  });
  if (row.cuil) row.cuil = row.cuil.replace(/\D/g, "") || null;
  if (row.dni) row.dni = row.dni.replace(/\D/g, "") || null;
  if (row.attendance_pin && !/^\d{4}$/.test(row.attendance_pin)) {
    throw httpError(400, "El PIN de fichaje tiene que ser de 4 dígitos");
  }
  // Sin fecha de baja no tiene sentido guardar un motivo.
  if ("termination_date" in row && !row.termination_date) row.termination_reason = null;
  return row;
}

async function assertEmployee(id) {
  const { data, error } = await supabase
    .from("employees")
    .select("id")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw httpError(404, "Empleado no encontrado");
}

// ---------------------------------------------------------------------------
// Empleados
// ---------------------------------------------------------------------------

self.getEmployees = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("employees")
      .select("*")
      .is("deleted_at", null)
      .order("last_name", { ascending: true })
      .order("first_name", { ascending: true });
    if (error) throw error;

    // Próximo vencimiento de estudios por empleado, para avisar en el listado.
    const { data: studies, error: studiesError } = await supabase
      .from("employee_files")
      .select("employee_id, expires_at")
      .eq("kind", "study")
      .is("deleted_at", null)
      .not("expires_at", "is", null);
    if (studiesError) throw studiesError;

    const nextExpiry = {};
    (studies || []).forEach((s) => {
      const current = nextExpiry[s.employee_id];
      if (!current || s.expires_at > current) nextExpiry[s.employee_id] = s.expires_at;
    });

    res.json({
      data: (data || []).map((e) => ({
        ...e,
        study_expires_at: nextExpiry[e.id] || null,
      })),
    });
  } catch (e) {
    return fail(res, e, "getEmployees");
  }
};

self.getEmployee = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("employees")
      .select("*")
      .eq("id", req.params.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw httpError(404, "Empleado no encontrado");
    res.json(data);
  } catch (e) {
    return fail(res, e, "getEmployee");
  }
};

self.createEmployee = async (req, res) => {
  try {
    const row = buildEmployeeRow(req.body || {});
    if (!row.first_name || !row.last_name || !row.hire_date) {
      throw httpError(400, "Nombre, apellido y fecha de alta son obligatorios");
    }
    const { data, error } = await supabase
      .from("employees")
      .insert(row)
      .select()
      .single();
    if (error) throw pinConflict(error);
    res.json(data);
  } catch (e) {
    return fail(res, e, "createEmployee");
  }
};

self.updateEmployee = async (req, res) => {
  try {
    const row = buildEmployeeRow(req.body || {});
    if (
      ("first_name" in row && !row.first_name) ||
      ("last_name" in row && !row.last_name) ||
      ("hire_date" in row && !row.hire_date)
    ) {
      throw httpError(400, "Nombre, apellido y fecha de alta son obligatorios");
    }
    row.updated_at = new Date();

    const { data, error } = await supabase
      .from("employees")
      .update(row)
      .eq("id", req.params.id)
      .is("deleted_at", null)
      .select()
      .maybeSingle();
    if (error) throw pinConflict(error);
    if (!data) throw httpError(404, "Empleado no encontrado");
    res.json(data);
  } catch (e) {
    return fail(res, e, "updateEmployee");
  }
};

// Borrado lógico del empleado y de todo su legajo. Los archivos adjuntos
// (estudios, documentación y certificados de licencias) se eliminan de R2 para
// no guardar documentos que ya no sirven. Para un egreso normal se usa la
// fecha de baja, no esta acción.
self.deleteEmployee = async (req, res) => {
  try {
    const employeeId = req.params.id;
    await assertEmployee(employeeId);
    const now = new Date();

    const { data: files, error: filesError } = await supabase
      .from("employee_files")
      .update({ deleted_at: now })
      .eq("employee_id", employeeId)
      .is("deleted_at", null)
      .select("file_key");
    if (filesError) throw filesError;

    const { data: leaves, error: leavesError } = await supabase
      .from("employee_leaves")
      .update({ deleted_at: now })
      .eq("employee_id", employeeId)
      .is("deleted_at", null)
      .select("file_key");
    if (leavesError) throw leavesError;

    const { error: notesError } = await supabase
      .from("employee_notes")
      .update({ deleted_at: now })
      .eq("employee_id", employeeId)
      .is("deleted_at", null);
    if (notesError) throw notesError;

    const { error } = await supabase
      .from("employees")
      .update({ deleted_at: now })
      .eq("id", employeeId)
      .is("deleted_at", null);
    if (error) throw error;

    const keys = [...(files || []), ...(leaves || [])].map((r) => r.file_key).filter(Boolean);
    await Promise.all(keys.map(removeFile));

    res.json({ success: true, id: employeeId, removed_files: keys.length });
  } catch (e) {
    return fail(res, e, "deleteEmployee");
  }
};

// ---------------------------------------------------------------------------
// Archivos (estudios y documentación)
// ---------------------------------------------------------------------------

self.uploadEmployeeFile = async (req, res) => {
  try {
    if (!req.file) throw httpError(400, "No se envió ningún archivo");
    const isAllowed =
      req.file.mimetype === "application/pdf" || req.file.mimetype.startsWith("image/");
    if (!isAllowed) throw httpError(400, "Solo se aceptan imágenes o PDF");

    const key = await r2.uploadBuffer({
      buffer: req.file.buffer,
      contentType: req.file.mimetype,
      originalName: req.file.originalname,
      prefix: FILE_PREFIX,
    });
    res.status(201).json({
      key,
      content_type: req.file.mimetype,
      original_name: req.file.originalname,
    });
  } catch (e) {
    return fail(res, e, "uploadEmployeeFile");
  }
};

// Descarta un archivo recién subido que no quedó asociado a ningún registro
// (por ejemplo si el guardado falló del lado del cliente). Solo borra keys que
// no estén referenciadas por un estudio, documento o licencia.
self.discardEmployeeUpload = async (req, res) => {
  try {
    const key = cleanText(req.body?.key);
    if (!key || !key.startsWith(FILE_PREFIX)) throw httpError(400, "Archivo inválido");

    if (await isFileReferenced(key)) throw httpError(409, "El archivo está en uso");
    await removeFile(key);
    res.json({ success: true });
  } catch (e) {
    return fail(res, e, "discardEmployeeUpload");
  }
};

self.getEmployeeFileUrl = async (req, res) => {
  try {
    const key = cleanText(req.query.key);
    if (!key || !key.startsWith(FILE_PREFIX)) throw httpError(400, "Archivo inválido");
    const url = await r2.getPresignedGetUrl(key, 3600);
    res.json({ url });
  } catch (e) {
    return fail(res, e, "getEmployeeFileUrl");
  }
};

self.getEmployeeFiles = async (req, res) => {
  try {
    let query = supabase
      .from("employee_files")
      .select("*")
      .eq("employee_id", req.params.id)
      .is("deleted_at", null);
    const kind = pickEnum(req.query.kind, FILE_KINDS);
    if (kind) query = query.eq("kind", kind);

    const { data, error } = await query
      .order("file_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });
    if (error) throw error;
    res.json({ data: data || [] });
  } catch (e) {
    return fail(res, e, "getEmployeeFiles");
  }
};

self.createEmployeeFile = async (req, res) => {
  try {
    const employeeId = req.params.id;
    await assertEmployee(employeeId);

    const body = req.body || {};
    const kind = pickEnum(body.kind, FILE_KINDS);
    const fileKey = cleanText(body.file_key);
    if (!kind) throw httpError(400, "Tipo de archivo inválido");
    if (!fileKey || !fileKey.startsWith(FILE_PREFIX)) throw httpError(400, "Falta el archivo");

    const isStudy = kind === "study";
    const row = {
      employee_id: employeeId,
      kind,
      title: cleanText(body.title),
      study_type: isStudy ? pickEnum(body.study_type, STUDY_TYPES) : null,
      result: isStudy ? pickEnum(body.result, STUDY_RESULTS) : null,
      file_date: cleanDate(body.file_date),
      expires_at: cleanDate(body.expires_at),
      file_key: fileKey,
      original_name: cleanText(body.original_name),
      content_type: cleanText(body.content_type),
    };
    if (!isStudy && !row.title) throw httpError(400, "Ingresá una descripción del documento");

    const { data, error } = await supabase
      .from("employee_files")
      .insert(row)
      .select()
      .single();
    if (error) throw error;
    res.json(data);
  } catch (e) {
    await removeUnreferencedFile(cleanText(req.body?.file_key));
    return fail(res, e, "createEmployeeFile");
  }
};

self.deleteEmployeeFile = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("employee_files")
      .update({ deleted_at: new Date() })
      .eq("id", req.params.fileId)
      .eq("employee_id", req.params.id)
      .is("deleted_at", null)
      .select("file_key")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw httpError(404, "Archivo no encontrado");
    await removeFile(data.file_key);
    res.json({ success: true, id: req.params.id });
  } catch (e) {
    return fail(res, e, "deleteEmployeeFile");
  }
};

// ---------------------------------------------------------------------------
// Observaciones
// ---------------------------------------------------------------------------

self.getEmployeeNotes = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("employee_notes")
      .select("*")
      .eq("employee_id", req.params.id)
      .is("deleted_at", null)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw error;
    res.json({ data: data || [] });
  } catch (e) {
    return fail(res, e, "getEmployeeNotes");
  }
};

self.createEmployeeNote = async (req, res) => {
  try {
    const employeeId = req.params.id;
    await assertEmployee(employeeId);

    const body = req.body || {};
    const date = cleanDate(body.date);
    const text = cleanText(body.text);
    if (!date || !text) throw httpError(400, "Fecha y texto son obligatorios");

    const userId = parseInt(req.headers["x-user-id"], 10);
    const row = {
      employee_id: employeeId,
      date,
      text,
      note_type: pickEnum(body.note_type, NOTE_TYPES) || "general",
      user_id: Number.isInteger(userId) ? userId : null,
      username: cleanText(req.headers["x-username"]),
    };

    const { data, error } = await supabase
      .from("employee_notes")
      .insert(row)
      .select()
      .single();
    if (error) throw error;
    res.json(data);
  } catch (e) {
    return fail(res, e, "createEmployeeNote");
  }
};

self.deleteEmployeeNote = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("employee_notes")
      .update({ deleted_at: new Date() })
      .eq("id", req.params.noteId)
      .eq("employee_id", req.params.id)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw httpError(404, "Observación no encontrada");
    res.json({ success: true, id: req.params.id });
  } catch (e) {
    return fail(res, e, "deleteEmployeeNote");
  }
};

// ---------------------------------------------------------------------------
// Licencias / ausencias
// ---------------------------------------------------------------------------

self.getEmployeeLeaves = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("employee_leaves")
      .select("*")
      .eq("employee_id", req.params.id)
      .is("deleted_at", null)
      .order("start_date", { ascending: false });
    if (error) throw error;
    res.json({ data: data || [] });
  } catch (e) {
    return fail(res, e, "getEmployeeLeaves");
  }
};

self.createEmployeeLeave = async (req, res) => {
  try {
    const employeeId = req.params.id;
    await assertEmployee(employeeId);

    const body = req.body || {};
    const leaveType = pickEnum(body.leave_type, LEAVE_TYPES);
    const startDate = cleanDate(body.start_date);
    const endDate = cleanDate(body.end_date);
    if (!leaveType || !startDate) throw httpError(400, "Tipo y fecha desde son obligatorios");
    if (endDate && endDate < startDate) {
      throw httpError(400, "La fecha hasta no puede ser anterior a la fecha desde");
    }
    const fileKey = cleanText(body.file_key);
    if (fileKey && !fileKey.startsWith(FILE_PREFIX)) throw httpError(400, "Archivo inválido");

    const row = {
      employee_id: employeeId,
      leave_type: leaveType,
      start_date: startDate,
      end_date: endDate,
      description: cleanText(body.description),
      file_key: fileKey,
      original_name: fileKey ? cleanText(body.original_name) : null,
      content_type: fileKey ? cleanText(body.content_type) : null,
    };

    const { data, error } = await supabase
      .from("employee_leaves")
      .insert(row)
      .select()
      .single();
    if (error) throw error;
    res.json(data);
  } catch (e) {
    await removeUnreferencedFile(cleanText(req.body?.file_key));
    return fail(res, e, "createEmployeeLeave");
  }
};

self.deleteEmployeeLeave = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("employee_leaves")
      .update({ deleted_at: new Date() })
      .eq("id", req.params.leaveId)
      .eq("employee_id", req.params.id)
      .is("deleted_at", null)
      .select("file_key")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw httpError(404, "Licencia no encontrada");
    await removeFile(data.file_key);
    res.json({ success: true, id: req.params.id });
  } catch (e) {
    return fail(res, e, "deleteEmployeeLeave");
  }
};

module.exports = self;
