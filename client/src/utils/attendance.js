import { DateTime } from "luxon";

// Cálculo de jornadas a partir de los fichajes. Lo usan la solapa Asistencia
// del legajo y el reporte general de horas, para que los dos den lo mismo.

export const ATTENDANCE_TZ = "America/Argentina/Buenos_Aires";

// Igual que en el backend (controllers/AttendanceController.js): una jornada
// abierta hace menos de esto se considera "en curso"; más, "sin egreso".
const MAX_SHIFT_MINUTES = 16 * 60;

export const toLocal = (iso) => DateTime.fromISO(iso).setZone(ATTENDANCE_TZ);

export const formatHour = (iso) => toLocal(iso).toFormat("HH:mm");

// 545 -> "9:05"
export function formatMinutes(minutes) {
  if (minutes == null) return "—";
  const total = Math.max(0, Math.round(minutes));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function monthRange(month) {
  const start = DateTime.fromFormat(month, "yyyy-MM", { zone: ATTENDANCE_TZ });
  return {
    from: start.toFormat("yyyy-MM-dd"),
    to: start.endOf("month").toFormat("yyyy-MM-dd"),
  };
}

export const currentMonth = () => DateTime.now().setZone(ATTENDANCE_TZ).toFormat("yyyy-MM");

export function shiftMonth(month, delta) {
  return DateTime.fromFormat(month, "yyyy-MM").plus({ months: delta }).toFormat("yyyy-MM");
}

export function monthLabel(month) {
  const text = DateTime.fromFormat(month, "yyyy-MM").setLocale("es").toFormat("LLLL yyyy");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Arma las jornadas a partir de fichajes vigentes (sin anulados).
 * Cada jornada: { day, in, out, minutes, status, declared, manual }
 *  - status: "ok" | "missing_out" | "missing_in" | "in_progress"
 *  - day: fecha (yyyy-MM-dd, hora argentina) del ingreso, o del egreso si no hay ingreso
 */
export function buildShifts(punches, now = DateTime.now()) {
  const sorted = [...punches]
    .filter((p) => !p.deleted_at)
    .sort((a, b) => a.punched_at.localeCompare(b.punched_at) || a.id - b.id);

  const shifts = [];
  let open = null;

  const push = (inPunch, outPunch, status) => {
    const minutes =
      inPunch && outPunch
        ? toLocal(outPunch.punched_at).diff(toLocal(inPunch.punched_at), "minutes").minutes
        : null;
    shifts.push({
      day: toLocal((inPunch || outPunch).punched_at).toFormat("yyyy-MM-dd"),
      in: inPunch,
      out: outPunch,
      minutes,
      status,
      declared: outPunch?.source === "declared",
      manual: inPunch?.source === "manual" || outPunch?.source === "manual"
    });
  };

  sorted.forEach((p) => {
    if (p.type === "in") {
      if (open) push(open, null, "missing_out");
      open = p;
    } else if (
      open &&
      toLocal(p.punched_at).diff(toLocal(open.punched_at), "minutes").minutes <= MAX_SHIFT_MINUTES
    ) {
      push(open, p, "ok");
      open = null;
    } else {
      // Egreso a más de 16 h del último ingreso: son dos jornadas incompletas,
      // no una larga (misma regla que la tablet).
      if (open) push(open, null, "missing_out");
      open = null;
      push(null, p, "missing_in");
    }
  });

  if (open) {
    const elapsed = now.diff(toLocal(open.punched_at), "minutes").minutes;
    push(open, null, elapsed < MAX_SHIFT_MINUTES ? "in_progress" : "missing_out");
  }
  return shifts;
}

export const shiftsInRange = (shifts, from, to) =>
  shifts.filter((s) => s.day >= from && s.day <= to);

// Totales de un conjunto de jornadas. Solo suman horas las jornadas completas.
export function summarize(shifts) {
  const days = new Set();
  const summary = {
    minutes: 0,
    days: 0,
    missingOut: 0,
    missingIn: 0,
    declared: 0,
    manual: 0,
    inProgress: 0,
  };
  shifts.forEach((s) => {
    if (s.minutes != null) {
      summary.minutes += s.minutes;
      days.add(s.day);
    }
    if (s.status === "missing_out") summary.missingOut += 1;
    if (s.status === "missing_in") summary.missingIn += 1;
    if (s.status === "in_progress") summary.inProgress += 1;
    if (s.declared) summary.declared += 1;
    if (s.manual) summary.manual += 1;
  });
  summary.days = days.size;
  summary.pending = summary.missingOut + summary.missingIn + summary.declared;
  return summary;
}

// Texto de observaciones de una jornada (para la tabla y el Excel).
export function shiftNotes(shift) {
  const notes = [];
  if (shift.status === "missing_out") notes.push("Sin egreso");
  if (shift.status === "missing_in") notes.push("Sin ingreso");
  if (shift.status === "in_progress") notes.push("En curso");
  if (shift.declared) notes.push("Egreso declarado por el empleado");
  if (shift.manual) notes.push("Corregido manualmente");
  return notes;
}
