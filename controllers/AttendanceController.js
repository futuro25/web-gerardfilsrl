"use strict";

const crypto = require("crypto");
const { DateTime } = require("luxon");
const supabase = require("./db");

// Registro de jornada. La pantalla /fichar no tiene usuario logueado: queda
// abierta en una tablet en planta. Para que no se pueda fichar desde cualquier
// lado, cada request trae la clave del dispositivo (x-kiosk-key), que tiene
// que coincidir con la variable de entorno ATTENDANCE_KIOSK_KEY.

// Si el último registro es un ingreso de hace menos de esto, el próximo
// fichaje es el egreso. Pasado ese tiempo se asume que olvidó fichar la salida
// y se toma como un ingreso nuevo (cubre turnos que cruzan la medianoche).
const MAX_SHIFT_MS = 16 * 60 * 60 * 1000;

// Un egreso antes de este lapso desde el ingreso pide confirmación.
const EARLY_OUT_MS = 2 * 60 * 60 * 1000;

const TZ = "America/Argentina/Buenos_Aires";

// Evita el doble toque: un segundo fichaje dentro de este lapso no se registra.
const DUPLICATE_WINDOW_MS = 60 * 1000;

// Límite de PIN errados por IP.
const MAX_FAILED_ATTEMPTS = 5;
const FAILED_WINDOW_MS = 10 * 60 * 1000;
const LOCKOUT_MS = 5 * 60 * 1000;
const failedAttempts = new Map(); // ip -> { count, firstAt, lockedUntil }

const self = {};

function fail(res, e, label) {
  console.error(`${label} error:`, e.message);
  return res.status(e.status || 500).json({ error: e.message });
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (forwarded) return String(forwarded).split(",")[0].trim();
  return req.socket?.remoteAddress || null;
}

function isValidKioskKey(provided) {
  const expected = process.env.ATTENDANCE_KIOSK_KEY;
  if (!expected || !provided) return false;
  const a = Buffer.from(String(provided));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

self.requireKiosk = (req, res, next) => {
  if (!isValidKioskKey(req.headers["x-kiosk-key"])) {
    return res
      .status(403)
      .json({ error: "Este dispositivo no está habilitado para fichar" });
  }
  next();
};

function lockoutRemainingMs(ip) {
  const entry = failedAttempts.get(ip);
  if (!entry?.lockedUntil) return 0;
  const remaining = entry.lockedUntil - Date.now();
  if (remaining <= 0) {
    failedAttempts.delete(ip);
    return 0;
  }
  return remaining;
}

function registerFailure(ip) {
  const now = Date.now();
  let entry = failedAttempts.get(ip);
  if (!entry || now - entry.firstAt > FAILED_WINDOW_MS) {
    entry = { count: 0, firstAt: now, lockedUntil: null };
  }
  entry.count += 1;
  if (entry.count >= MAX_FAILED_ATTEMPTS) entry.lockedUntil = now + LOCKOUT_MS;
  failedAttempts.set(ip, entry);
}

function isActive(employee) {
  if (!employee.termination_date) return true;
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });
  return employee.termination_date > today;
}

// Hora de salida que declara el empleado (HH:MM, hora argentina). Se toma el
// día del ingreso; si la hora es anterior al ingreso, es del día siguiente
// (turno que cruza la medianoche). Tiene que quedar dentro de las 16 horas.
function declaredExitTime(lastInIso, exitTime, now) {
  const match = /^(\d{2}):(\d{2})$/.exec(String(exitTime || ""));
  const hour = match ? Number(match[1]) : NaN;
  const minute = match ? Number(match[2]) : NaN;
  if (!(hour <= 23 && minute <= 59)) throw httpError(400, "Ingresá una hora válida");

  const lastIn = DateTime.fromISO(lastInIso).setZone(TZ);
  let exit = lastIn.set({ hour, minute, second: 0, millisecond: 0 });
  if (exit <= lastIn) exit = exit.plus({ days: 1 });

  if (exit.toMillis() - lastIn.toMillis() > MAX_SHIFT_MS || exit.toMillis() > now) {
    throw httpError(
      400,
      `Revisá la hora: ingresaste a las ${lastIn.toFormat("HH:mm")}`
    );
  }
  return exit.toUTC().toISO();
}

// Sirve para que la pantalla sepa al cargar si el dispositivo está habilitado
// y si el PIN necesita la clave de acceso (PIN_KEY).
// El largo de la clave sirve para dibujar los puntos, como con el PIN.
self.checkKiosk = (req, res) =>
  res.json({
    ok: true,
    pin_key: Boolean(process.env.PIN_KEY),
    pin_key_length: process.env.PIN_KEY ? String(process.env.PIN_KEY).length : 0,
  });

// ---------------------------------------------------------------------------
// Clave de acceso al PIN. Con PIN_KEY definida, fichar con PIN requiere que
// alguien autorizado la ingrese antes en la tablet ("Usar PIN"). La clave se
// cambia por un permiso firmado de corta duración que acompaña al fichaje.
// ---------------------------------------------------------------------------

const PIN_TOKEN_MS = 3 * 60 * 1000;
const keyAttempts = new Map(); // ip -> { count, firstAt, lockedUntil }

function signPinToken(payload) {
  return crypto
    .createHmac("sha256", `${process.env.PIN_KEY}|${process.env.ATTENDANCE_KIOSK_KEY || ""}`)
    .update(`pin:${payload}`)
    .digest("base64url");
}

function assertPinToken(token) {
  if (!process.env.PIN_KEY) return;
  const [exp, sig] = String(token || "").split(".");
  const expected = exp ? signPinToken(exp) : "";
  const valid =
    sig &&
    sig.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected)) &&
    Number(exp) > Date.now();
  if (!valid) throw httpError(403, "Ingresá la clave de acceso para usar el PIN");
}

self.unlockPin = (req, res) => {
  const ip = clientIp(req);
  try {
    const expectedKey = process.env.PIN_KEY;
    if (!expectedKey) return res.json({ pin_token: null });

    const entry = keyAttempts.get(ip);
    if (entry?.lockedUntil && entry.lockedUntil > Date.now()) {
      const minutes = Math.ceil((entry.lockedUntil - Date.now()) / 60000);
      throw httpError(
        429,
        `Demasiados intentos. Probá de nuevo en ${minutes} minuto${minutes === 1 ? "" : "s"}`
      );
    }

    const a = Buffer.from(String(req.body?.key ?? ""));
    const b = Buffer.from(expectedKey);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      const now = Date.now();
      let next = entry;
      if (!next || now - next.firstAt > FAILED_WINDOW_MS) {
        next = { count: 0, firstAt: now, lockedUntil: null };
      }
      next.count += 1;
      if (next.count >= MAX_FAILED_ATTEMPTS) next.lockedUntil = now + LOCKOUT_MS;
      keyAttempts.set(ip, next);
      throw httpError(403, "Clave incorrecta");
    }
    keyAttempts.delete(ip);

    const exp = String(Date.now() + PIN_TOKEN_MS);
    res.json({ pin_token: `${exp}.${signPinToken(exp)}` });
  } catch (e) {
    return fail(res, e, "attendance unlock pin");
  }
};

self.punch = async (req, res) => {
  const ip = clientIp(req);
  try {
    const locked = lockoutRemainingMs(ip);
    if (locked) {
      const minutes = Math.ceil(locked / 60000);
      throw httpError(
        429,
        `Demasiados intentos. Probá de nuevo en ${minutes} minuto${minutes === 1 ? "" : "s"}`
      );
    }

    assertPinToken(req.body?.pin_token);

    const pin = String(req.body?.pin ?? "");
    if (!/^\d{4}$/.test(pin)) throw httpError(400, "El PIN tiene 4 dígitos");

    const { data: employee, error } = await supabase
      .from("employees")
      .select("id, first_name, last_name, termination_date")
      .eq("attendance_pin", pin)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) throw error;
    if (!employee || !isActive(employee)) {
      registerFailure(ip);
      throw httpError(404, "PIN incorrecto");
    }
    failedAttempts.delete(ip);

    res.json(await registerPunch(req, employee, { method: "pin" }));
  } catch (e) {
    return fail(res, e, "attendance punch");
  }
};

// Decide si corresponde ingreso o egreso y lo graba. La usan el fichaje con
// PIN y el fichaje con reconocimiento facial (method = "pin" | "face").
// Devuelve la respuesta para la pantalla.
async function registerPunch(req, employee, { method, faceScore = null }) {
  const ip = clientIp(req);
  const { data: last, error: lastError } = await supabase
    .from("employee_attendance")
    .select("type, punched_at")
    .eq("employee_id", employee.id)
    .is("deleted_at", null)
    .order("punched_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastError) throw lastError;

  const now = Date.now();
  const sinceLast = last ? now - new Date(last.punched_at).getTime() : Infinity;
  const name = { first_name: employee.first_name, last_name: employee.last_name };
  const action = req.body?.action || null;
  const meta = {
    employee_id: employee.id,
    ip,
    user_agent: String(req.headers["user-agent"] || "").slice(0, 300) || null,
    method,
    face_score: faceScore,
  };

  if (!action && sinceLast < DUPLICATE_WINDOW_MS) {
    return {
      duplicate: true,
      type: last.type,
      punched_at: last.punched_at,
      employee: name,
    };
  }

  const openIn = last?.type === "in";
  const situation = !openIn
    ? "in"
    : sinceLast < EARLY_OUT_MS
      ? "early_out"
      : sinceLast < MAX_SHIFT_MS
        ? "out"
        : "missing_out";

  // La confirmación tiene que corresponder a la situación actual: si cambió
  // entre la pregunta y la respuesta (por ejemplo, fichó en otro dispositivo),
  // se vuelve a empezar.
  const expected = {
    confirm_out: ["early_out"],
    declare_out: ["missing_out"],
    skip_out: ["missing_out"],
  };
  if (action && !expected[action]?.includes(situation)) {
    throw httpError(409, "Volvé a fichar");
  }

  // Egreso a menos de 2 horas del ingreso: probablemente se olvidó de que ya
  // había fichado. Se pide confirmación antes de guardar.
  if (situation === "early_out" && action !== "confirm_out") {
    return { confirm: "early_out", last_in: last.punched_at, employee: name };
  }

  // Ingreso abierto hace más de 16 horas: se olvidó de fichar la salida.
  // Puede declarar a qué hora salió o seguir sin hacerlo (lo corrige un admin).
  if (situation === "missing_out" && !action) {
    return { confirm: "missing_out", last_in: last.punched_at, employee: name };
  }

  const nowIso = new Date(now).toISOString();
  const rows = [];
  let declaredOut = null;

  if (action === "declare_out") {
    declaredOut = declaredExitTime(last.punched_at, req.body?.exit_time, now);
    rows.push({ ...meta, type: "out", source: "declared", punched_at: declaredOut });
  }
  const type = situation === "early_out" || situation === "out" ? "out" : "in";
  rows.push({ ...meta, type, source: "kiosk", punched_at: nowIso });

  // Un solo insert: el egreso declarado y el ingreso se guardan juntos o ninguno.
  const { error: insertError } = await supabase.from("employee_attendance").insert(rows);
  if (insertError) throw insertError;

  return {
    duplicate: false,
    type,
    punched_at: nowIso,
    declared_out: declaredOut,
    skipped_out: action === "skip_out",
    employee: name,
  };
}
self.registerPunch = registerPunch;
self.isActive = isActive;

// ---------------------------------------------------------------------------
// Administración (solapa Asistencia y reporte de horas). Estas rutas cuelgan
// del router de empleados, así que ya exigen un usuario ADMIN.
// ---------------------------------------------------------------------------

const PUNCH_COLUMNS =
  "id, employee_id, type, punched_at, source, method, username, reason, created_at, deleted_at, deleted_by, deleted_reason";

function cleanText(value) {
  const v = String(value ?? "").trim();
  return v || null;
}

function currentUser(req) {
  const userId = parseInt(req.headers["x-user-id"], 10);
  return {
    user_id: Number.isInteger(userId) ? userId : null,
    username: cleanText(req.headers["x-username"]),
  };
}

// Rango de fechas (hora argentina) -> instantes UTC. Se trae un día de más a
// cada lado para poder armar las jornadas que cruzan la medianoche en los
// bordes del período; el cliente las asigna al día del ingreso.
function rangeBounds(query) {
  const from = DateTime.fromISO(String(query.from || ""), { zone: TZ });
  const to = DateTime.fromISO(String(query.to || ""), { zone: TZ });
  if (!from.isValid || !to.isValid || to < from) {
    throw httpError(400, "Período inválido");
  }
  if (to.diff(from, "days").days > 366) throw httpError(400, "El período máximo es de un año");
  return {
    fromDate: from.toFormat("yyyy-MM-dd"),
    toDate: to.toFormat("yyyy-MM-dd"),
    start: from.startOf("day").minus({ days: 1 }).toUTC().toISO(),
    end: to.startOf("day").plus({ days: 2 }).toUTC().toISO(),
  };
}

// Supabase devuelve como máximo 1000 filas por consulta: se pide de a páginas.
const PAGE_SIZE = 1000;
async function fetchAll(buildQuery) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await buildQuery().range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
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

// Horarios (todos los vigentes: el cliente elige el que corresponde a cada día)
// y licencias que se superponen con el período (no cuentan como ausencia).
async function loadSchedulesAndLeaves({ employeeId, from, to }) {
  let schedulesQuery = supabase
    .from("employee_schedules")
    .select("id, employee_id, valid_from, days, username, created_at")
    .is("deleted_at", null)
    .order("valid_from", { ascending: true });
  let leavesQuery = supabase
    .from("employee_leaves")
    .select("id, employee_id, leave_type, start_date, end_date")
    .is("deleted_at", null)
    .lte("start_date", to)
    .or(`end_date.is.null,end_date.gte.${from}`);
  if (employeeId) {
    schedulesQuery = schedulesQuery.eq("employee_id", employeeId);
    leavesQuery = leavesQuery.eq("employee_id", employeeId);
  }
  const [{ data: schedules, error: e1 }, { data: leaves, error: e2 }] = await Promise.all([
    schedulesQuery,
    leavesQuery,
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  return { schedules: schedules || [], leaves: leaves || [] };
}

const isoDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
const isoTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""));

// Valida y normaliza { "1": { start, end } | null, ... "7": ... }.
function cleanScheduleDays(days) {
  if (!days || typeof days !== "object") throw httpError(400, "Horario inválido");
  const clean = {};
  let workingDays = 0;
  for (let d = 1; d <= 7; d += 1) {
    const day = days[d] ?? days[String(d)];
    if (!day) {
      clean[d] = null;
      continue;
    }
    if (!isoTime(day.start) || !isoTime(day.end) || day.start === day.end) {
      throw httpError(400, "Revisá las horas de entrada y salida");
    }
    clean[d] = { start: day.start, end: day.end };
    workingDays += 1;
  }
  if (!workingDays) throw httpError(400, "Marcá al menos un día laborable");
  return clean;
}

self.createEmployeeSchedule = async (req, res) => {
  try {
    await assertEmployee(req.params.id);
    const validFrom = req.body?.valid_from;
    if (!isoDate(validFrom)) throw httpError(400, "Indicá desde cuándo rige el horario");
    const days = cleanScheduleDays(req.body?.days);
    const { data, error } = await supabase
      .from("employee_schedules")
      .insert({ employee_id: req.params.id, valid_from: validFrom, days, ...currentUser(req) })
      .select("id, employee_id, valid_from, days, username, created_at")
      .single();
    if (error) {
      if (error.code === "23505") {
        throw httpError(409, "Ya hay un horario que rige desde esa fecha. Eliminalo o elegí otra fecha");
      }
      throw error;
    }
    res.json(data);
  } catch (e) {
    return fail(res, e, "createEmployeeSchedule");
  }
};

self.deleteEmployeeSchedule = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("employee_schedules")
      .update({ deleted_at: new Date() })
      .eq("id", req.params.scheduleId)
      .eq("employee_id", req.params.id)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw httpError(404, "Horario no encontrado");
    res.json({ ok: true });
  } catch (e) {
    return fail(res, e, "deleteEmployeeSchedule");
  }
};

// Fichajes de un empleado, incluidos los anulados (se muestran tachados).
self.getEmployeeAttendance = async (req, res) => {
  try {
    const { start, end, fromDate, toDate } = rangeBounds(req.query);
    await assertEmployee(req.params.id);
    const data = await fetchAll(() =>
      supabase
        .from("employee_attendance")
        .select(PUNCH_COLUMNS)
        .eq("employee_id", req.params.id)
        .gte("punched_at", start)
        .lt("punched_at", end)
        .order("punched_at", { ascending: true })
        .order("id", { ascending: true })
    );
    const extra = await loadSchedulesAndLeaves({
      employeeId: req.params.id,
      from: fromDate,
      to: toDate,
    });
    res.json({ data, ...extra });
  } catch (e) {
    return fail(res, e, "getEmployeeAttendance");
  }
};

// Carga manual de un fichaje faltante. El motivo es obligatorio.
self.createEmployeeAttendance = async (req, res) => {
  try {
    const employeeId = req.params.id;
    await assertEmployee(employeeId);
    const { type, date, time } = req.body || {};
    const reason = cleanText(req.body?.reason);
    if (!["in", "out"].includes(type)) throw httpError(400, "Elegí ingreso o egreso");
    if (!reason) throw httpError(400, "Indicá el motivo de la carga manual");

    const at = DateTime.fromISO(`${date}T${time}`, { zone: TZ });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !/^\d{2}:\d{2}$/.test(String(time)) || !at.isValid) {
      throw httpError(400, "Fecha u hora inválida");
    }
    if (at.toMillis() > Date.now()) throw httpError(400, "No se puede cargar un fichaje a futuro");

    const { data, error } = await supabase
      .from("employee_attendance")
      .insert({
        employee_id: employeeId,
        type,
        punched_at: at.toUTC().toISO(),
        source: "manual",
        reason,
        ...currentUser(req),
      })
      .select(PUNCH_COLUMNS)
      .single();
    if (error) throw error;
    res.json(data);
  } catch (e) {
    return fail(res, e, "createEmployeeAttendance");
  }
};

// Anulación de un fichaje: no se borra, queda tachado con quién y por qué.
self.deleteEmployeeAttendance = async (req, res) => {
  try {
    const reason = cleanText(req.body?.reason);
    if (!reason) throw httpError(400, "Indicá el motivo de la anulación");
    const { username } = currentUser(req);

    const { data, error } = await supabase
      .from("employee_attendance")
      .update({ deleted_at: new Date(), deleted_by: username, deleted_reason: reason })
      .eq("id", req.params.punchId)
      .eq("employee_id", req.params.id)
      .is("deleted_at", null)
      .select(PUNCH_COLUMNS)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw httpError(404, "Fichaje no encontrado o ya anulado");
    res.json(data);
  } catch (e) {
    return fail(res, e, "deleteEmployeeAttendance");
  }
};

// Reporte general: empleados (activos en el período o con fichajes) y sus
// fichajes vigentes. Las horas se calculan en el cliente con la misma lógica
// que la solapa Asistencia (client/src/utils/attendance.js).
self.getAttendanceReport = async (req, res) => {
  try {
    const { start, end, fromDate, toDate } = rangeBounds(req.query);
    const [{ data: employees, error }, punches] = await Promise.all([
      supabase
        .from("employees")
        .select("id, first_name, last_name, position, hire_date, termination_date")
        .is("deleted_at", null)
        .order("last_name", { ascending: true })
        .order("first_name", { ascending: true }),
      fetchAll(() =>
        supabase
          .from("employee_attendance")
          .select("id, employee_id, type, punched_at, source")
          .is("deleted_at", null)
          .gte("punched_at", start)
          .lt("punched_at", end)
          .order("punched_at", { ascending: true })
          .order("id", { ascending: true })
      ),
    ]);
    if (error) throw error;
    const extra = await loadSchedulesAndLeaves({ from: fromDate, to: toDate });
    res.json({ employees: employees || [], punches, ...extra });
  } catch (e) {
    return fail(res, e, "getAttendanceReport");
  }
};

self.declaredExitTime = declaredExitTime; // expuesto para pruebas

module.exports = self;
