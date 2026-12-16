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

// 25 -> "25 min", 75 -> "1:15 h"
export function formatDuration(minutes) {
  const total = Math.max(0, Math.round(minutes || 0));
  return total < 60 ? `${total} min` : `${formatMinutes(total)} h`;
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

// ---------------------------------------------------------------------------
// Horario: llegadas tarde, salidas anticipadas, horas extra y ausencias.
// ---------------------------------------------------------------------------

// Minutos de tolerancia: llegar hasta 10 min tarde, irse hasta 10 min antes o
// quedarse hasta 10 min después de la salida no se cuenta.
export const TOLERANCE_MINUTES = 10;

export const WEEKDAYS = [
  { value: 1, short: "Lun", label: "Lunes" },
  { value: 2, short: "Mar", label: "Martes" },
  { value: 3, short: "Mié", label: "Miércoles" },
  { value: 4, short: "Jue", label: "Jueves" },
  { value: 5, short: "Vie", label: "Viernes" },
  { value: 6, short: "Sáb", label: "Sábado" },
  { value: 7, short: "Dom", label: "Domingo" },
];

// Horario vigente un día: el último con valid_from <= día.
export function scheduleFor(schedules, day) {
  let current = null;
  (schedules || []).forEach((s) => {
    if (s.valid_from <= day && (!current || s.valid_from > current.valid_from)) current = s;
  });
  return current;
}

// Horario de ese día puntual ({ start, end } o null si no es laborable).
export function planFor(schedules, day) {
  const schedule = scheduleFor(schedules, day);
  if (!schedule) return null;
  const weekday = DateTime.fromISO(day).weekday;
  const plan = schedule.days?.[weekday] ?? schedule.days?.[String(weekday)];
  return plan ? { ...plan, schedule } : null;
}

// "Lun a Vie 8:00 a 17:00 · Sáb 8:00 a 12:00"
export function describeSchedule(schedule) {
  if (!schedule) return "";
  const groups = [];
  WEEKDAYS.forEach((w) => {
    const d = schedule.days?.[w.value] ?? schedule.days?.[String(w.value)];
    if (!d) return;
    const key = `${d.start}-${d.end}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key && last.to === w.value - 1) {
      last.to = w.value;
    } else {
      groups.push({ key, from: w.value, to: w.value, start: d.start, end: d.end });
    }
  });
  const short = (n) => WEEKDAYS[n - 1].short;
  return groups
    .map((g) => {
      const days =
        g.from === g.to ? short(g.from) : g.to - g.from === 1
          ? `${short(g.from)} y ${short(g.to)}`
          : `${short(g.from)} a ${short(g.to)}`;
      return `${days} ${g.start} a ${g.end}`;
    })
    .join(" · ");
}

const LEAVE_LABELS = {
  enfermedad: "Enfermedad",
  accidente: "Accidente",
  vacaciones: "Vacaciones",
  estudio: "Examen / estudio",
  familiar: "Familiar",
  sin_goce: "Sin goce de sueldo",
  otra: "Licencia",
};

function leaveFor(leaves, day) {
  return (leaves || []).find(
    (l) => l.start_date.slice(0, 10) <= day && (!l.end_date || l.end_date.slice(0, 10) >= day)
  );
}

const at = (day, time) =>
  DateTime.fromISO(`${day}T${time}`, { zone: ATTENDANCE_TZ });

/**
 * Días del período con su análisis. Solo se listan los días con fichajes,
 * los laborables sin fichar (ausencia o licencia) y nada más.
 * Cada día: { day, shifts, plan, leave, absent, minutes, lateMinutes,
 *             earlyMinutes, extraMinutes }
 * - Ausencia: día laborable, ya pasado, sin fichajes ni licencia, con un
 *   horario vigente (no se cuentan días anteriores a cargar el horario) y
 *   dentro de la relación laboral (entre el alta y la baja).
 */
export function buildDays({ shifts, schedules, leaves, from, to, employee, now = DateTime.now() }) {
  const today = now.setZone(ATTENDANCE_TZ).toFormat("yyyy-MM-dd");
  const hire = employee?.hire_date ? employee.hire_date.slice(0, 10) : null;
  const termination = employee?.termination_date ? employee.termination_date.slice(0, 10) : null;

  const shiftsByDay = {};
  shifts.forEach((s) => {
    (shiftsByDay[s.day] = shiftsByDay[s.day] || []).push(s);
  });

  const days = [];
  for (
    let d = DateTime.fromISO(from);
    d.toFormat("yyyy-MM-dd") <= to;
    d = d.plus({ days: 1 })
  ) {
    const day = d.toFormat("yyyy-MM-dd");
    const dayShifts = shiftsByDay[day] || [];
    const plan = planFor(schedules, day);
    const employed = (!hire || day >= hire) && (!termination || day <= termination);
    const leave = plan && employed ? leaveFor(leaves, day) : null;

    if (!dayShifts.length && !(plan && employed && day < today)) continue;

    const info = {
      day,
      shifts: dayShifts,
      plan,
      leave: leave ? LEAVE_LABELS[leave.leave_type] || "Licencia" : null,
      absent: !dayShifts.length && !leave,
      minutes: dayShifts.reduce((sum, s) => sum + (s.minutes || 0), 0),
      lateMinutes: 0,
      earlyMinutes: 0,
      extraMinutes: 0,
    };

    if (dayShifts.length && plan) {
      const start = at(day, plan.start);
      let end = at(day, plan.end);
      if (end <= start) end = end.plus({ days: 1 }); // turno nocturno

      const firstIn = dayShifts.find((s) => s.in)?.in;
      if (firstIn) {
        const late = toLocal(firstIn.punched_at).diff(start, "minutes").minutes;
        if (late > TOLERANCE_MINUTES) info.lateMinutes = Math.round(late);
      }
      const lastOut = [...dayShifts].reverse().find((s) => s.out)?.out;
      if (lastOut) {
        const diff = toLocal(lastOut.punched_at).diff(end, "minutes").minutes;
        if (diff < -TOLERANCE_MINUTES) info.earlyMinutes = Math.round(-diff);
        if (diff > TOLERANCE_MINUTES) info.extraMinutes = Math.round(diff);
      }
    } else if (dayShifts.length && !plan && scheduleFor(schedules, day)) {
      // Día no laborable según su horario: todo lo trabajado es extra.
      info.extraMinutes = Math.round(info.minutes);
    }
    days.push(info);
  }
  return days;
}

export function summarizeDays(days) {
  const summary = { late: 0, lateMinutes: 0, early: 0, extraMinutes: 0, absences: 0, leaveDays: 0 };
  days.forEach((d) => {
    if (d.lateMinutes) {
      summary.late += 1;
      summary.lateMinutes += d.lateMinutes;
    }
    if (d.earlyMinutes) summary.early += 1;
    summary.extraMinutes += d.extraMinutes;
    if (d.absent) summary.absences += 1;
    if (d.leave && !d.shifts.length) summary.leaveDays += 1;
  });
  return summary;
}

// Observaciones de un día según el horario (para la tabla y el Excel).
export function dayNotes(day) {
  const notes = [];
  if (day.absent) notes.push("Ausente");
  if (day.leave && !day.shifts.length) notes.push(`Licencia: ${day.leave}`);
  if (day.lateMinutes) notes.push(`Llegó ${formatDuration(day.lateMinutes)} tarde`);
  if (day.earlyMinutes) notes.push(`Se fue ${formatDuration(day.earlyMinutes)} antes`);
  if (day.extraMinutes) notes.push(`${formatDuration(day.extraMinutes)} extra`);
  if (day.shifts.length && !day.plan && day.extraMinutes) notes.push("Día no laborable");
  return notes;
}
