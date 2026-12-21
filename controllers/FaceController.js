"use strict";

// Fichaje con reconocimiento facial (@vladmandic/human).
//
// La tablet calcula el "descriptor" de la cara (1024 números) y lo manda; el
// servidor lo compara con los rostros registrados (employee_face_templates).
// Los descriptores de los demás empleados nunca salen del servidor.
// El registro se autoriza solo con el DNI: por eso se rechaza una cara que ya
// está registrada a nombre de otro, la foto queda en el legajo y un
// administrador puede eliminar el rostro desde la solapa Asistencia.

const crypto = require("crypto");
const supabase = require("./db");
const AttendanceController = require("./AttendanceController");
const r2 = require("../services/r2");

// Similitud 0..1 a partir de la cual se considera la misma persona.
const THRESHOLD = Number(process.env.FACE_THRESHOLD) || 0.6;

const DESCRIPTOR_LENGTH = 1024;
const MIN_SAMPLES = 3;
const MAX_SAMPLES = 8;

// La foto del registro queda en el legajo, como un documento más.
const FILE_PREFIX = "empleados/";
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

// Después de reconocer la cara, las preguntas de confirmación (egreso
// temprano, egreso olvidado) se responden con este comprobante firmado, sin
// volver a mirar a la cámara.
const FACE_TOKEN_MS = 2 * 60 * 1000;

// Los rostros se leen de la base y se guardan un rato en memoria: cada
// fichaje compara contra todos. Registrar o eliminar un rostro lo invalida.
const CACHE_MS = 60 * 1000;
let cache = null; // { at, faces: [{ employee, descriptors }] }

const self = {};

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function fail(res, e, label) {
  console.error(`${label} error:`, e.message);
  return res.status(e.status || 500).json({ error: e.message });
}

const isActive = (employee) => AttendanceController.isActive(employee);

// ---------------------------------------------------------------------------
// Rostros registrados
// ---------------------------------------------------------------------------

async function loadFaces() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.faces;
  // Dos consultas en vez de un join: así no depende de que Supabase tenga la
  // relación entre las tablas en su caché de esquema.
  const { data: templates, error } = await supabase
    .from("employee_face_templates")
    .select("employee_id, descriptors")
    .is("deleted_at", null);
  if (error) throw error;

  const ids = [...new Set((templates || []).map((t) => t.employee_id))];
  let employees = [];
  if (ids.length) {
    const { data, error: empError } = await supabase
      .from("employees")
      .select("id, first_name, last_name, termination_date")
      .in("id", ids)
      .is("deleted_at", null);
    if (empError) throw empError;
    employees = data || [];
  }
  const byId = new Map(employees.filter(isActive).map((e) => [e.id, e]));

  const faces = (templates || [])
    .filter((t) => byId.has(t.employee_id))
    .map((t) => {
      const e = byId.get(t.employee_id);
      return {
        employee: { id: e.id, first_name: e.first_name, last_name: e.last_name },
        descriptors: t.descriptors,
      };
    });
  cache = { at: Date.now(), faces };
  return faces;
}

const invalidateFaces = () => {
  cache = null;
};

// Misma cuenta que human.match.similarity (distancia euclídea normalizada,
// multiplier 25, rango 0.2..0.8), para que los números coincidan con la
// documentación de la librería.
function similarity(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  const dist = Math.round(100 * 25 * sum) / 100;
  if (dist === 0) return 1;
  const norm = (1 - Math.sqrt(dist) / 100 - 0.2) / (0.8 - 0.2);
  return Math.round(100 * Math.max(Math.min(norm, 1), 0)) / 100;
}

function bestMatch(descriptor, faces, excludeId = null) {
  const scores = faces
    .filter((f) => excludeId == null || String(f.employee.id) !== String(excludeId))
    .map((f) => ({
      employee: f.employee,
      similarity: Math.max(...f.descriptors.map((d) => similarity(descriptor, d))),
    }))
    .sort((a, b) => b.similarity - a.similarity);
  return scores[0] || null;
}

function cleanDescriptor(value) {
  if (!Array.isArray(value) || value.length !== DESCRIPTOR_LENGTH) return null;
  const out = value.map(Number);
  return out.every(Number.isFinite) ? out : null;
}

function parseDescriptors(value) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(String(value || "[]"));
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Comprobante para responder las preguntas después de reconocer la cara
// ---------------------------------------------------------------------------

function signToken(payload) {
  return crypto
    .createHmac("sha256", process.env.ATTENDANCE_KIOSK_KEY || "")
    .update(`face:${payload}`)
    .digest("base64url");
}

function createFaceToken(employeeId, score) {
  const payload = `${employeeId}.${score}.${Date.now() + FACE_TOKEN_MS}`;
  return `${payload}.${signToken(payload)}`;
}

function readFaceToken(token) {
  const [id, score, exp, sig] = String(token || "").split(".");
  const payload = `${id}.${score}.${exp}`;
  const expected = signToken(payload);
  const valid =
    sig &&
    sig.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)) &&
    Number(exp) > Date.now();
  if (!valid) throw httpError(409, "Volvé a fichar");
  return { employeeId: Number(id), score: Number(score) };
}

// ---------------------------------------------------------------------------
// Rutas del kiosco (ya exigen la clave del dispositivo)
// ---------------------------------------------------------------------------

// Sube la foto a R2 y la agrega a los documentos del legajo. Devuelve el id.
async function saveEnrollPhoto(employeeId, photo) {
  const key = await r2.uploadBuffer({
    buffer: photo.buffer,
    contentType: "image/jpeg",
    originalName: "registro-facial.jpg",
    prefix: FILE_PREFIX,
  });
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });
  const { data, error } = await supabase
    .from("employee_files")
    .insert({
      employee_id: employeeId,
      kind: "document",
      title: "Foto de registro facial (fichaje)",
      file_date: today,
      file_key: key,
      original_name: "registro-facial.jpg",
      content_type: "image/jpeg",
    })
    .select("id")
    .single();
  if (error) {
    await r2.deleteObject(key).catch(() => {});
    throw error;
  }
  return data.id;
}

// Registro (multipart): dni, descriptors (JSON) y photo (JPEG). Reemplaza el
// rostro anterior del empleado; la foto se suma a su legajo.
self.enroll = async (req, res) => {
  try {
    const dni = String(req.body?.dni ?? "").replace(/\D/g, "");
    if (dni.length < 7 || dni.length > 8) throw httpError(400, "Ingresá un DNI válido");

    const photo = req.file;
    if (!photo || photo.mimetype !== "image/jpeg" || photo.size > MAX_PHOTO_BYTES) {
      throw httpError(400, "No se pudo tomar la foto. Probá de nuevo");
    }

    const descriptors = parseDescriptors(req.body?.descriptors).map(cleanDescriptor).filter(Boolean);
    if (descriptors.length < MIN_SAMPLES || descriptors.length > MAX_SAMPLES) {
      throw httpError(400, "No se pudo capturar bien la cara. Probá de nuevo");
    }

    const { data: employee, error } = await supabase
      .from("employees")
      .select("id, first_name, last_name, termination_date")
      .eq("dni", dni)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw error;
    if (!employee || !isActive(employee)) {
      throw httpError(404, "No hay un empleado activo con ese DNI");
    }

    // Si la cara ya está registrada a nombre de otro empleado, se rechaza: es
    // la forma de detectar que alguien se registró con un DNI ajeno.
    invalidateFaces();
    const conflict = bestMatch(descriptors[0], await loadFaces(), employee.id);
    if (conflict && conflict.similarity >= THRESHOLD) {
      throw httpError(
        409,
        `Esta cara ya está registrada a nombre de ${conflict.employee.first_name} ${conflict.employee.last_name}`
      );
    }

    // Primero la foto: si no se pudo guardar en el legajo, no se registra.
    const photoFileId = await saveEnrollPhoto(employee.id, photo);

    const { error: offError } = await supabase
      .from("employee_face_templates")
      .update({ deleted_at: new Date(), deleted_by: "nuevo registro" })
      .eq("employee_id", employee.id)
      .is("deleted_at", null);
    if (offError) throw offError;

    const { error: insertError } = await supabase.from("employee_face_templates").insert({
      employee_id: employee.id,
      descriptors,
      samples: descriptors.length,
      photo_file_id: photoFileId,
      ip: String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "")
        .split(",")[0]
        .trim() || null,
      user_agent: String(req.headers["user-agent"] || "").slice(0, 300) || null,
    });
    if (insertError) throw insertError;
    invalidateFaces();

    res.json({
      ok: true,
      employee: { first_name: employee.first_name, last_name: employee.last_name },
      samples: descriptors.length,
    });
  } catch (e) {
    return fail(res, e, "face enroll");
  }
};

// Fichaje con la cara: { descriptor } la primera vez; { face_token, action,
// exit_time } para responder una confirmación. Misma lógica que el PIN.
self.punch = async (req, res) => {
  try {
    let employeeId;
    let score;
    if (req.body?.face_token) {
      ({ employeeId, score } = readFaceToken(req.body.face_token));
    } else {
      const descriptor = cleanDescriptor(req.body?.descriptor);
      if (!descriptor) throw httpError(400, "Descriptor inválido");
      if (req.body?.action) throw httpError(400, "Volvé a fichar");
      const match = bestMatch(descriptor, await loadFaces());
      if (!match || match.similarity < THRESHOLD) throw httpError(404, "No te reconocimos");
      employeeId = match.employee.id;
      score = match.similarity;
    }

    const { data: employee, error } = await supabase
      .from("employees")
      .select("id, first_name, last_name, termination_date")
      .eq("id", employeeId)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw error;
    if (!employee || !isActive(employee)) throw httpError(404, "Empleado no activo");

    const result = await AttendanceController.registerPunch(req, employee, {
      method: "face",
      faceScore: score,
    });
    res.json({
      ...result,
      face_token: result.confirm ? createFaceToken(employee.id, score) : undefined,
    });
  } catch (e) {
    return fail(res, e, "face punch");
  }
};

// ---------------------------------------------------------------------------
// Administración (router de empleados: exige usuario ADMIN)
// ---------------------------------------------------------------------------

self.getEmployeeFace = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("employee_face_templates")
      .select("id, samples, created_at, photo_file_id")
      .eq("employee_id", req.params.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.json({ face: null });

    // Foto del registro (en el legajo) con un link temporal para la miniatura.
    let photoUrl = null;
    if (data.photo_file_id) {
      const { data: file, error: fileError } = await supabase
        .from("employee_files")
        .select("file_key")
        .eq("id", data.photo_file_id)
        .is("deleted_at", null)
        .maybeSingle();
      if (fileError) throw fileError;
      if (file?.file_key) photoUrl = await r2.getPresignedGetUrl(file.file_key, 3600);
    }
    res.json({ face: { ...data, photo_url: photoUrl } });
  } catch (e) {
    return fail(res, e, "getEmployeeFace");
  }
};

self.deleteEmployeeFace = async (req, res) => {
  try {
    const username = String(req.headers["x-username"] || "").trim() || "admin";
    const { data, error } = await supabase
      .from("employee_face_templates")
      .update({ deleted_at: new Date(), deleted_by: username })
      .eq("employee_id", req.params.id)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw httpError(404, "El empleado no tiene un rostro registrado");
    invalidateFaces();
    res.json({ ok: true });
  } catch (e) {
    return fail(res, e, "deleteEmployeeFace");
  }
};

module.exports = self;
