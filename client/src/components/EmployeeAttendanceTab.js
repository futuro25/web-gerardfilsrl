import { useMemo, useState } from "react";
import { DateTime } from "luxon";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Button from "./common/Button";
import Spinner from "./common/Spinner";
import ConfirmDialog from "./common/ConfirmDialog";
import * as utils from "../utils/utils";
import {
  ATTENDANCE_TZ,
  buildDays,
  buildShifts,
  currentMonth,
  dayNotes,
  formatHour,
  formatMinutes,
  monthLabel,
  monthRange,
  shiftMonth,
  shiftNotes,
  shiftsInRange,
  summarize,
  summarizeDays,
  toLocal,
} from "../utils/attendance";
import {
  createEmployeeAttendance,
  deleteEmployeeAttendance,
  fetchEmployeeAttendance,
} from "../apis/api.employees";
import ScheduleSection from "./EmployeeScheduleSection";
import EmployeeFaceSection from "./EmployeeFaceSection";
import { queryEmployeeAttendanceKey } from "../apis/queryKeys";

// Solapa Asistencia del legajo: jornadas del mes, correcciones manuales y
// fichajes anulados. Los fichajes nunca se borran: se anulan con un motivo.

const TYPE_LABEL = { in: "Ingreso", out: "Egreso" };
const SOURCE_LABEL = { manual: "Manual", declared: "Declarado" };
// Cómo se identificó en la tablet (solo los fichajes del kiosco).
const METHOD_LABEL = { face: "Rostro", pin: "PIN" };

const LABEL_CLASS = "text-xs font-medium text-slate-600 mb-1 block";
const FIELD_CLASS =
  "w-full h-10 px-2 border border-slate-200 rounded bg-white text-sm text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-400";

const pill = (className) =>
  utils.cn(
    "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
    className,
  );

// "Lun 14/12"
function dayLabel(day) {
  const d = DateTime.fromISO(day).setLocale("es");
  const weekday = d.toFormat("ccc").replace(".", "");
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${d.toFormat("dd/MM")}`;
}

const nowLocal = () => DateTime.now().setZone(ATTENDANCE_TZ);

export default function EmployeeAttendanceTab({ employeeId, employee }) {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(currentMonth);
  const [form, setForm] = useState(null); // valores iniciales del formulario de carga
  const [annulTarget, setAnnulTarget] = useState(null);
  const [annulReason, setAnnulReason] = useState("");
  const [annulError, setAnnulError] = useState(null);

  const { from, to } = monthRange(month);
  const queryKey = queryEmployeeAttendanceKey(employeeId, from, to);
  const {
    data: res,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey,
    queryFn: () => fetchEmployeeAttendance({ employeeId, from, to }),
  });
  const punches = useMemo(() => res?.data || [], [res]);

  const shifts = useMemo(
    () => shiftsInRange(buildShifts(punches), from, to),
    [punches, from, to],
  );
  const summary = useMemo(() => summarize(shifts), [shifts]);
  const schedules = useMemo(() => res?.schedules || [], [res]);
  const days = useMemo(
    () =>
      buildDays({ shifts, schedules, leaves: res?.leaves || [], from, to, employee }),
    [shifts, schedules, res, from, to, employee],
  );
  const daySummary = useMemo(() => summarizeDays(days), [days]);
  const annulled = useMemo(
    () =>
      punches.filter((p) => {
        if (!p.deleted_at) return false;
        const day = toLocal(p.punched_at).toFormat("yyyy-MM-dd");
        return day >= from && day <= to;
      }),
    [punches, from, to],
  );

  const invalidate = () => {
    queryClient.invalidateQueries({
      queryKey: ["employee-attendance", employeeId],
    });
    queryClient.invalidateQueries({ queryKey: ["attendance-report"] });
  };

  const annulMut = useMutation({
    mutationFn: ({ id, reason }) =>
      deleteEmployeeAttendance({ employeeId, id, reason }),
    onSuccess: () => {
      invalidate();
      setAnnulTarget(null);
    },
    onError: (e) => setAnnulError(e.message),
  });

  const openForm = (initial = {}) =>
    setForm({
      type: "in",
      date: nowLocal().toFormat("yyyy-MM-dd"),
      time: "",
      reason: "",
      ...initial,
    });

  const openAnnul = (punch) => {
    setAnnulTarget(punch);
    setAnnulReason("");
    setAnnulError(null);
  };

  const isCurrentMonth = month === currentMonth();

  return (
    <div className="flex flex-col gap-4">
      <EmployeeFaceSection employeeId={employeeId} />
      {!isLoading && !isError && (
        <ScheduleSection
          employeeId={employeeId}
          schedules={schedules}
          onSaved={invalidate}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className="p-2 rounded-md text-slate-500 hover:bg-slate-100"
            aria-label="Mes anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-semibold text-slate-800 min-w-[9rem] text-center">
            {monthLabel(month)}
          </span>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            disabled={isCurrentMonth}
            className="p-2 rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent"
            aria-label="Mes siguiente"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        {!form && (
          <Button variant="alternative" size="sm" onClick={() => openForm()}>
            Cargar fichaje
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <SummaryCard label="Horas trabajadas" value={formatMinutes(summary.minutes)} />
        <SummaryCard
          label="Horas extra"
          value={formatMinutes(daySummary.extraMinutes)}
        />
        <SummaryCard
          label="Llegadas tarde"
          value={daySummary.late}
          tone={daySummary.late > 0 ? "warn" : undefined}
        />
        <SummaryCard
          label="Ausencias"
          value={daySummary.absences}
          tone={daySummary.absences > 0 ? "bad" : undefined}
        />
        <SummaryCard
          label="Pendientes a revisar"
          value={summary.pending}
          tone={summary.pending > 0 ? "warn" : "ok"}
        />
      </div>

      {form && (
        <PunchForm
          employeeId={employeeId}
          initial={form}
          onDone={() => {
            setForm(null);
            invalidate();
          }}
          onCancel={() => setForm(null)}
        />
      )}

      {isLoading ? (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      ) : isError ? (
        <p className="text-sm text-red-600 text-center py-6">
          {error?.message}
        </p>
      ) : days.length === 0 ? (
        <p className="text-sm text-slate-500 text-center py-6">
          No hay fichajes en {monthLabel(month).toLowerCase()}.
        </p>
      ) : (
        <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                <th className="px-3 py-2 font-medium">Día</th>
                <th className="px-3 py-2 font-medium">Ingreso</th>
                <th className="px-3 py-2 font-medium">Egreso</th>
                <th className="px-3 py-2 font-medium text-right">Horas</th>
                <th className="px-3 py-2 font-medium text-right">Extra</th>
                <th className="px-3 py-2 font-medium">Observaciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {days.map((d) =>
                d.shifts.length === 0 ? (
                  <tr key={d.day} className={d.absent ? "bg-red-50/40" : ""}>
                    <td className="px-3 py-2 whitespace-nowrap text-slate-700">
                      {dayLabel(d.day)}
                    </td>
                    <td className="px-3 py-2" colSpan={2}>
                      {d.absent ? (
                        <span className="inline-flex items-center gap-2">
                          <span className={pill("border-red-200 bg-red-50 text-red-700")}>
                            Ausente
                          </span>
                          <button
                            type="button"
                            onClick={() => openForm({ type: "in", date: d.day })}
                            className="text-xs font-medium text-blue-600 hover:underline"
                          >
                            Cargar fichaje
                          </button>
                        </span>
                      ) : (
                        <span className={pill("border-slate-200 bg-slate-50 text-slate-600")}>
                          Licencia: {d.leave}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-400">—</td>
                    <td className="px-3 py-2" />
                    <td className="px-3 py-2 text-xs text-slate-500">
                      {d.plan ? `Horario ${d.plan.start} a ${d.plan.end}` : ""}
                    </td>
                  </tr>
                ) : (
                  d.shifts.map((s, i) => {
                    const notes = [
                      ...(i === 0 ? dayNotes(d).filter((n) => !n.endsWith("extra")) : []),
                      ...shiftNotes(s).filter(
                        (n) => !["Sin egreso", "Sin ingreso", "En curso"].includes(n),
                      ),
                    ];
                    return (
                      <tr key={(s.in || s.out).id} className="align-middle">
                        <td className="px-3 py-2 whitespace-nowrap text-slate-700">
                          {i === 0 ? dayLabel(d.day) : ""}
                        </td>
                        <td className="px-3 py-2">
                          {s.in ? (
                            <PunchCell
                              punch={s.in}
                              onAnnul={openAnnul}
                              warn={i === 0 && d.lateMinutes > 0}
                            />
                          ) : (
                            <MissingCell
                              onLoad={() =>
                                openForm({
                                  type: "in",
                                  date: toLocal(s.out.punched_at).toFormat("yyyy-MM-dd"),
                                })
                              }
                            />
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {s.out ? (
                            <PunchCell
                              punch={s.out}
                              onAnnul={openAnnul}
                              warn={i === d.shifts.length - 1 && d.earlyMinutes > 0}
                            />
                          ) : s.status === "in_progress" ? (
                            <span className={pill("border-sky-200 bg-sky-50 text-sky-700")}>
                              En curso
                            </span>
                          ) : (
                            <MissingCell
                              onLoad={() =>
                                openForm({
                                  type: "out",
                                  date: toLocal(s.in.punched_at).toFormat("yyyy-MM-dd"),
                                })
                              }
                            />
                          )}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-medium text-slate-800">
                          {s.minutes != null ? formatMinutes(s.minutes) : "—"}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-emerald-700">
                          {i === d.shifts.length - 1 && d.extraMinutes
                            ? formatMinutes(d.extraMinutes)
                            : ""}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-500">{notes.join(" · ")}</td>
                      </tr>
                    );
                  })
                ),
              )}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 bg-slate-50">
                <td className="px-3 py-2 text-xs font-semibold text-slate-600" colSpan={3}>
                  Total del mes
                </td>
                <td className="px-3 py-2 text-right tabular-nums font-bold text-slate-900">
                  {formatMinutes(summary.minutes)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums font-bold text-emerald-700">
                  {daySummary.extraMinutes ? formatMinutes(daySummary.extraMinutes) : ""}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {annulled.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Fichajes anulados
          </h3>
          <ul className="text-xs text-slate-500 flex flex-col gap-1">
            {annulled.map((p) => (
              <li key={p.id}>
                <span className="line-through">
                  {dayLabel(toLocal(p.punched_at).toFormat("yyyy-MM-dd"))} ·{" "}
                  {TYPE_LABEL[p.type]} {formatHour(p.punched_at)}
                </span>{" "}
                — anulado{p.deleted_by ? ` por ${p.deleted_by}` : ""}
                {p.deleted_reason ? `: ${p.deleted_reason}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(annulTarget)}
        onOpenChange={(open) =>
          !open && !annulMut.isPending && setAnnulTarget(null)
        }
        title="¿Anular fichaje?"
        description="No se borra: queda tachado en la lista de anulados, con tu usuario y el motivo."
        confirmLabel="Anular"
        variant="destructive"
        isLoading={annulMut.isPending}
        onConfirm={() => {
          if (!annulReason.trim()) {
            setAnnulError("Indicá el motivo");
            return;
          }
          setAnnulError(null);
          return annulMut
            .mutateAsync({ id: annulTarget.id, reason: annulReason })
            .catch(() => {});
        }}
      >
        {annulTarget && (
          <div className="flex flex-col gap-2">
            <span className="text-slate-800 font-medium">
              {TYPE_LABEL[annulTarget.type]} ·{" "}
              {dayLabel(toLocal(annulTarget.punched_at).toFormat("yyyy-MM-dd"))}{" "}
              {formatHour(annulTarget.punched_at)}
            </span>
            <label className={LABEL_CLASS}>
              Motivo *
              <textarea
                rows={2}
                value={annulReason}
                onChange={(e) => setAnnulReason(e.target.value)}
                placeholder="Ej: fichó por error, fichaje duplicado…"
                className="mt-1 w-full px-2 py-1.5 border border-slate-200 rounded bg-white text-sm font-normal text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-400"
              />
            </label>
            {annulError && <p className="text-sm text-red-600">{annulError}</p>}
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}

function SummaryCard({ label, value, tone }) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg px-3 py-2.5">
      <p className="text-[11px] text-slate-500 uppercase tracking-wide">
        {label}
      </p>
      <p
        className={utils.cn(
          "text-lg font-bold mt-0.5 tabular-nums",
          tone === "warn"
            ? "text-amber-600"
            : tone === "bad"
              ? "text-red-600"
              : tone === "ok"
              ? "text-green-600"
              : "text-slate-800",
        )}
      >
        {value}
      </p>
    </div>
  );
}

// warn: la hora está fuera del horario (llegó tarde o se fue antes).
function PunchCell({ punch, onAnnul, warn }) {
  const source = SOURCE_LABEL[punch.source];
  const detail =
    punch.source === "manual"
      ? `Cargado por ${punch.username || "un administrador"}${punch.reason ? `: ${punch.reason}` : ""}`
      : punch.source === "declared"
        ? "Hora informada por el empleado al fichar el ingreso siguiente"
        : null;
  return (
    <span className="group inline-flex items-center gap-1.5">
      <span
        className={utils.cn(
          "tabular-nums",
          warn ? "text-amber-700 font-semibold" : "text-slate-800",
        )}
      >
        {formatHour(punch.punched_at)}
      </span>
      {!source && METHOD_LABEL[punch.method] && (
        <span
          title={punch.method === "face" ? "Fichó con reconocimiento facial" : "Fichó con PIN"}
          className={pill("border-slate-200 bg-slate-50 text-slate-500")}
        >
          {METHOD_LABEL[punch.method]}
        </span>
      )}
      {source && (
        <span
          title={detail || undefined}
          className={pill(
            punch.source === "manual"
              ? "border-violet-200 bg-violet-50 text-violet-700"
              : "border-amber-200 bg-amber-50 text-amber-700",
          )}
        >
          {source}
        </span>
      )}
      <button
        type="button"
        onClick={() => onAnnul(punch)}
        className="p-1 rounded text-slate-300 hover:text-red-600 hover:bg-red-50"
        title="Anular fichaje"
        aria-label="Anular fichaje"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </span>
  );
}

function MissingCell({ onLoad }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={pill("border-amber-200 bg-amber-50 text-amber-700")}>
        Falta
      </span>
      <button
        type="button"
        onClick={onLoad}
        className="text-xs font-medium text-blue-600 hover:underline"
      >
        Cargar
      </button>
    </span>
  );
}

function PunchForm({ employeeId, initial, onDone, onCancel }) {
  const [values, setValues] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const set = (field) => (e) =>
    setValues((v) => ({ ...v, [field]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!values.time) return setSaveError("Ingresá la hora");
    if (!values.reason.trim())
      return setSaveError("Indicá el motivo de la carga manual");
    setSaving(true);
    setSaveError(null);
    try {
      await createEmployeeAttendance({ employeeId, ...values });
      onDone();
    } catch (err) {
      setSaveError(err.message || "Error al guardar");
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-3 bg-slate-50 border border-slate-200 rounded-lg p-4"
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className={LABEL_CLASS}>
          Tipo
          <select
            className={utils.cn(FIELD_CLASS, "mt-1")}
            value={values.type}
            onChange={set("type")}
          >
            <option value="in">Ingreso</option>
            <option value="out">Egreso</option>
          </select>
        </label>
        <label className={LABEL_CLASS}>
          Fecha
          <input
            type="date"
            className={utils.cn(FIELD_CLASS, "mt-1")}
            value={values.date}
            max={nowLocal().toFormat("yyyy-MM-dd")}
            onChange={set("date")}
          />
        </label>
        <label className={LABEL_CLASS}>
          Hora
          <input
            type="time"
            className={utils.cn(FIELD_CLASS, "mt-1")}
            value={values.time}
            onChange={set("time")}
          />
        </label>
      </div>
      <label className={LABEL_CLASS}>
        Motivo *
        <input
          type="text"
          className={utils.cn(FIELD_CLASS, "mt-1")}
          value={values.reason}
          onChange={set("reason")}
          placeholder="Ej: se olvidó de fichar, la tablet no tenía conexión…"
        />
      </label>
      <p className="text-xs text-slate-500">
        Queda marcado como carga manual, con tu usuario y el motivo.
      </p>
      {saveError && <p className="text-sm text-red-600">{saveError}</p>}
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outlined"
          size="sm"
          onClick={onCancel}
          disabled={saving}
        >
          Cancelar
        </Button>
        <Button type="submit" variant="alternative" size="sm" disabled={saving}>
          {saving ? "Guardando…" : "Guardar fichaje"}
        </Button>
      </div>
    </form>
  );
}
