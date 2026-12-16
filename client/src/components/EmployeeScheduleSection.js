import { useState } from "react";
import { DateTime } from "luxon";
import { Clock, X } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import Button from "./common/Button";
import ConfirmDialog from "./common/ConfirmDialog";
import * as utils from "../utils/utils";
import {
  ATTENDANCE_TZ,
  TOLERANCE_MINUTES,
  WEEKDAYS,
  describeSchedule,
  scheduleFor,
} from "../utils/attendance";
import { createEmployeeSchedule, deleteEmployeeSchedule } from "../apis/api.employees";

// Horario del empleado (en la solapa Asistencia). Cada horario rige desde una
// fecha: si cambia, se carga uno nuevo y los días anteriores se siguen
// calculando con el que tenían.

const PRESETS = [
  { label: "7 a 16", start: "07:00", end: "16:00" },
  { label: "8 a 16", start: "08:00", end: "16:00" },
  { label: "8 a 17", start: "08:00", end: "17:00" },
];

const todayLocal = () => DateTime.now().setZone(ATTENDANCE_TZ).toFormat("yyyy-MM-dd");

const FIELD_CLASS =
  "h-9 px-2 border border-slate-200 rounded bg-white text-sm text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-400 disabled:bg-slate-50 disabled:text-slate-300";

function weekdaysWith(start, end) {
  const days = {};
  WEEKDAYS.forEach((w) => {
    days[w.value] = w.value <= 5 ? { start, end } : null;
  });
  return days;
}

function emptyForm(current) {
  return {
    valid_from: todayLocal(),
    days: current
      ? Object.fromEntries(
          WEEKDAYS.map((w) => [w.value, current.days?.[w.value] ?? current.days?.[String(w.value)] ?? null])
        )
      : weekdaysWith("08:00", "17:00"),
  };
}

export default function ScheduleSection({ employeeId, schedules, onSaved }) {
  const [form, setForm] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const today = todayLocal();
  const current = scheduleFor(schedules, today);
  const upcoming = schedules.filter((s) => s.valid_from > today);
  const sorted = [...schedules].sort((a, b) => b.valid_from.localeCompare(a.valid_from));

  const saveMut = useMutation({
    mutationFn: (body) => createEmployeeSchedule({ employeeId, ...body }),
    onSuccess: () => {
      setForm(null);
      onSaved();
    },
    onError: (e) => setSaveError(e.message),
  });

  const deleteMut = useMutation({
    mutationFn: (id) => deleteEmployeeSchedule({ employeeId, id }),
    onSuccess: () => {
      setDeleteTarget(null);
      onSaved();
    },
  });

  const setDay = (weekday, value) =>
    setForm((f) => ({ ...f, days: { ...f.days, [weekday]: value } }));

  const onSubmit = (e) => {
    e.preventDefault();
    setSaveError(null);
    const working = WEEKDAYS.filter((w) => form.days[w.value]);
    if (!working.length) return setSaveError("Marcá al menos un día laborable");
    if (working.some((w) => !form.days[w.value].start || !form.days[w.value].end)) {
      return setSaveError("Completá la entrada y la salida de cada día marcado");
    }
    saveMut.mutate(form);
  };

  return (
    <div className="flex flex-col gap-3 border border-slate-200 rounded-lg bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Clock className="w-4 h-4 text-slate-400" />
        <span className="text-sm font-semibold text-slate-700">Horario</span>
        {current ? (
          <span className="text-sm text-slate-700">
            {describeSchedule(current)}
            <span className="text-xs text-slate-400">
              {" "}
              · desde {utils.formatDate(current.valid_from)}
            </span>
          </span>
        ) : (
          <span className="text-sm text-amber-700">
            Sin horario: no se calculan llegadas tarde, horas extra ni ausencias.
          </span>
        )}
        {!form && (
          <Button
            variant="outlined"
            size="sm"
            className="ml-auto"
            onClick={() => {
              setSaveError(null);
              setForm(emptyForm(current));
            }}
          >
            {current ? "Cambiar horario" : "Cargar horario"}
          </Button>
        )}
      </div>

      {upcoming.length > 0 && !form && (
        <p className="text-xs text-slate-500">
          Próximo cambio: {describeSchedule(upcoming[0])} desde{" "}
          {utils.formatDate(upcoming[0].valid_from)}
        </p>
      )}

      {form && (
        <form onSubmit={onSubmit} className="flex flex-col gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">Lunes a viernes:</span>
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setForm((f) => ({ ...f, days: weekdaysWith(p.start, p.end) }))}
                className="px-2.5 py-1 rounded-full border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-[6rem_auto_auto] gap-x-3 gap-y-2 items-center w-fit">
            {WEEKDAYS.map((w) => {
              const day = form.days[w.value];
              return (
                <div key={w.value} className="contents">
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={Boolean(day)}
                      onChange={(e) =>
                        setDay(w.value, e.target.checked ? { start: "08:00", end: "17:00" } : null)
                      }
                    />
                    {w.label}
                  </label>
                  <input
                    type="time"
                    aria-label={`Entrada ${w.label}`}
                    className={FIELD_CLASS}
                    disabled={!day}
                    value={day?.start || ""}
                    onChange={(e) => setDay(w.value, { ...day, start: e.target.value })}
                  />
                  <input
                    type="time"
                    aria-label={`Salida ${w.label}`}
                    className={FIELD_CLASS}
                    disabled={!day}
                    value={day?.end || ""}
                    onChange={(e) => setDay(w.value, { ...day, end: e.target.value })}
                  />
                </div>
              );
            })}
          </div>

          <label className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
            Rige desde
            <input
              type="date"
              className={FIELD_CLASS}
              value={form.valid_from}
              onChange={(e) => setForm((f) => ({ ...f, valid_from: e.target.value }))}
            />
          </label>
          <p className="text-xs text-slate-500">
            Los días anteriores a esa fecha se siguen calculando con el horario que tenían. Las
            ausencias se cuentan desde que hay un horario cargado. Tolerancia de{" "}
            {TOLERANCE_MINUTES} minutos para llegadas tarde, salidas anticipadas y horas extra.
          </p>

          {saveError && <p className="text-sm text-red-600">{saveError}</p>}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outlined"
              size="sm"
              onClick={() => setForm(null)}
              disabled={saveMut.isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="alternative" size="sm" disabled={saveMut.isPending}>
              {saveMut.isPending ? "Guardando…" : "Guardar horario"}
            </Button>
          </div>
        </form>
      )}

      {sorted.length > 1 && !form && (
        <details className="text-xs text-slate-500">
          <summary className="cursor-pointer select-none">Historial de horarios</summary>
          <ul className="mt-2 flex flex-col gap-1">
            {sorted.map((s) => (
              <li key={s.id} className="flex items-center gap-2">
                <span>
                  Desde {utils.formatDate(s.valid_from)}: {describeSchedule(s)}
                  {s.username ? ` (cargado por ${s.username})` : ""}
                </span>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(s)}
                  className="p-1 rounded text-slate-300 hover:text-red-600 hover:bg-red-50"
                  title="Eliminar horario"
                  aria-label="Eliminar horario"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {sorted.length === 1 && !form && current && (
        <button
          type="button"
          onClick={() => setDeleteTarget(current)}
          className="self-start text-xs text-slate-400 hover:text-red-600"
        >
          Eliminar horario
        </button>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && !deleteMut.isPending && setDeleteTarget(null)}
        title="¿Eliminar horario?"
        description="Los días que regía pasan a calcularse con el horario anterior, o sin horario si no hay otro."
        confirmLabel="Eliminar"
        variant="destructive"
        isLoading={deleteMut.isPending}
        onConfirm={() => deleteMut.mutateAsync(deleteTarget.id).catch(() => {})}
      >
        {deleteTarget && (
          <span className="text-slate-800 font-medium">
            Desde {utils.formatDate(deleteTarget.valid_from)}: {describeSchedule(deleteTarget)}
          </span>
        )}
        {deleteMut.isError && <p className="text-sm text-red-600 mt-2">{deleteMut.error?.message}</p>}
      </ConfirmDialog>
    </div>
  );
}
