import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import * as XLSX from "xlsx-js-style";
import { useQuery } from "@tanstack/react-query";
import Button from "./common/Button";
import Spinner from "./common/Spinner";
import * as utils from "../utils/utils";
import {
  buildShifts,
  currentMonth,
  formatHour,
  formatMinutes,
  monthLabel,
  monthRange,
  shiftMonth,
  shiftNotes,
  buildDays,
  dayNotes,
  summarizeDays,
  shiftsInRange,
  summarize,
} from "../utils/attendance";
import { fetchAttendanceReport } from "../apis/api.employees";
import { queryAttendanceReportKey } from "../apis/queryKeys";

// Reporte general de horas: todos los empleados en un período (mes o quincena).

const PERIODS = [
  { value: "month", label: "Mes completo" },
  { value: "q1", label: "1ª quincena" },
  { value: "q2", label: "2ª quincena" },
];

function periodRange(month, period) {
  const { from, to } = monthRange(month);
  if (period === "q1") return { from, to: `${month}-15` };
  if (period === "q2") return { from: `${month}-16`, to };
  return { from, to };
}

const pill = (className) =>
  utils.cn(
    "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
    className,
  );

const hoursDecimal = (minutes) => Math.round((minutes / 60) * 100) / 100;

function exportToExcel(rows, { from, to }) {
  const bold = {
    font: { bold: true },
    fill: { patternType: "solid", fgColor: { rgb: "FFE8E8E8" } },
  };
  const styleHeader = (sheet, headers) =>
    headers.forEach((_, i) => {
      const cell = sheet[XLSX.utils.encode_cell({ r: 0, c: i })];
      if (cell) cell.s = bold;
    });

  const summaryHeaders = [
    "Apellido",
    "Nombre",
    "Posición",
    "Días trabajados",
    "Horas (h:mm)",
    "Horas (decimal)",
    "Sin egreso",
    "Sin ingreso",
    "Egresos declarados",
    "Corregidos",
    "Horas extra (h:mm)",
    "Horas extra (decimal)",
    "Llegadas tarde",
    "Minutos tarde",
    "Salidas anticipadas",
    "Ausencias",
    "Días de licencia",
  ];
  const summarySheet = XLSX.utils.aoa_to_sheet([
    summaryHeaders,
    ...rows.map(({ employee: e, summary: s }) => [
      e.last_name,
      e.first_name,
      e.position || "",
      s.days,
      formatMinutes(s.minutes),
      hoursDecimal(s.minutes),
      s.missingOut,
      s.missingIn,
      s.declared,
      s.manual,
      formatMinutes(s.extraMinutes),
      hoursDecimal(s.extraMinutes),
      s.late,
      s.lateMinutes,
      s.early,
      s.absences,
      s.leaveDays,
    ]),
  ]);
  styleHeader(summarySheet, summaryHeaders);
  summarySheet["!cols"] = summaryHeaders.map((h) => ({
    wch: Math.max(12, h.length + 2),
  }));

  const detailHeaders = [
    "Apellido",
    "Nombre",
    "Día",
    "Horario",
    "Ingreso",
    "Egreso",
    "Horas (h:mm)",
    "Horas (decimal)",
    "Extra (h:mm)",
    "Observaciones",
  ];
  const detailRows = [];
  rows.forEach(({ employee: e, days }) =>
    days.forEach((d) => {
      const horario = d.plan ? `${d.plan.start} a ${d.plan.end}` : "";
      if (!d.shifts.length) {
        detailRows.push([
          e.last_name,
          e.first_name,
          utils.formatDate(d.day),
          horario,
          "",
          "",
          "",
          "",
          "",
          dayNotes(d).join("; "),
        ]);
        return;
      }
      d.shifts.forEach((s, i) => {
        const last = i === d.shifts.length - 1;
        detailRows.push([
          e.last_name,
          e.first_name,
          utils.formatDate(d.day),
          horario,
          s.in ? formatHour(s.in.punched_at) : "",
          s.out ? formatHour(s.out.punched_at) : "",
          s.minutes != null ? formatMinutes(s.minutes) : "",
          s.minutes != null ? hoursDecimal(s.minutes) : "",
          last && d.extraMinutes ? formatMinutes(d.extraMinutes) : "",
          [...(i === 0 ? dayNotes(d) : []), ...shiftNotes(s)].join("; "),
        ]);
      });
    }),
  );
  const detailSheet = XLSX.utils.aoa_to_sheet([detailHeaders, ...detailRows]);
  styleHeader(detailSheet, detailHeaders);
  detailSheet["!cols"] = detailHeaders.map((h, i) => ({
    wch: i === detailHeaders.length - 1 ? 45 : Math.max(12, h.length + 2),
  }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, summarySheet, "Resumen");
  XLSX.utils.book_append_sheet(workbook, detailSheet, "Detalle");
  XLSX.writeFile(workbook, `horas-${from}-al-${to}.xlsx`);
}

export default function AttendanceReport({ onOpenEmployee }) {
  const [month, setMonth] = useState(currentMonth);
  const [period, setPeriod] = useState("month");
  const [onlyPending, setOnlyPending] = useState(false);

  const { from, to } = periodRange(month, period);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: queryAttendanceReportKey(from, to),
    queryFn: () => fetchAttendanceReport({ from, to }),
  });

  const rows = useMemo(() => {
    if (!data) return [];
    const group = (list) => {
      const out = {};
      (list || []).forEach((item) => {
        (out[item.employee_id] = out[item.employee_id] || []).push(item);
      });
      return out;
    };
    const byEmployee = group(data.punches);
    const schedulesByEmployee = group(data.schedules);
    const leavesByEmployee = group(data.leaves);
    return data.employees
      .map((employee) => {
        const shifts = shiftsInRange(
          buildShifts(byEmployee[employee.id] || []),
          from,
          to,
        );
        const days = buildDays({
          shifts,
          schedules: schedulesByEmployee[employee.id] || [],
          leaves: leavesByEmployee[employee.id] || [],
          from,
          to,
          employee,
        });
        return {
          employee,
          shifts,
          days,
          summary: { ...summarize(shifts), ...summarizeDays(days) },
        };
      })
      .filter(({ employee: e, shifts }) => {
        // Se muestran los que estuvieron empleados en el período o ficharon en él.
        const employed =
          (!e.hire_date || e.hire_date.slice(0, 10) <= to) &&
          (!e.termination_date || e.termination_date.slice(0, 10) >= from);
        return employed || shifts.length > 0;
      });
  }, [data, from, to]);

  const visible = onlyPending
    ? rows.filter((r) => r.summary.pending > 0)
    : rows;
  const totals = useMemo(
    () => ({
      ...summarize(rows.flatMap((r) => r.shifts)),
      ...summarizeDays(rows.flatMap((r) => r.days)),
    }),
    [rows],
  );
  const isCurrentMonth = month === currentMonth();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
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
        <select
          className="border rounded px-2 py-1.5 text-sm bg-white"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        >
          {PERIODS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-600 ml-1">
          <input
            type="checkbox"
            checked={onlyPending}
            onChange={(e) => setOnlyPending(e.target.checked)}
          />
          Solo con pendientes
        </label>
        <Button
          variant="outlined"
          size="sm"
          className="ml-auto"
          onClick={() => exportToExcel(visible, { from, to })}
          disabled={visible.length === 0}
        >
          Exportar Excel
        </Button>
      </div>

      <p className="text-xs text-slate-500 -mt-2">
        Del {utils.formatDate(from)} al {utils.formatDate(to)}. Solo suman horas
        las jornadas con ingreso y egreso.
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card label="Horas trabajadas" value={formatMinutes(totals.minutes)} />
        <Card label="Horas extra" value={formatMinutes(totals.extraMinutes)} />
        <Card
          label="Llegadas tarde"
          value={totals.late}
          className={totals.late > 0 ? "text-amber-600" : undefined}
        />
        <Card
          label="Ausencias"
          value={totals.absences}
          className={totals.absences > 0 ? "text-red-600" : undefined}
        />
        <Card
          label="Pendientes a revisar"
          value={totals.pending}
          className={totals.pending > 0 ? "text-amber-600" : "text-green-600"}
        />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : isError ? (
        <p className="text-sm text-red-600 py-6 text-center">
          {error?.message}
        </p>
      ) : (
        <div className="bg-slate-50 rounded-xl overflow-hidden border border-slate-200">
          <div className="overflow-x-auto bg-white">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-slate-100 text-left">
                  <th className="p-3 font-medium text-slate-600">
                    Apellido y nombre
                  </th>
                  <th className="p-3 font-medium text-slate-600">Posición</th>
                  <th className="p-3 font-medium text-slate-600 text-right w-20">
                    Días
                  </th>
                  <th className="p-3 font-medium text-slate-600 text-right w-24">
                    Horas
                  </th>
                  <th className="p-3 font-medium text-slate-600 text-right w-24">
                    Extra
                  </th>
                  <th className="p-3 font-medium text-slate-600 text-right w-20">
                    Tarde
                  </th>
                  <th className="p-3 font-medium text-slate-600 text-right w-24">
                    Ausencias
                  </th>
                  <th className="p-3 font-medium text-slate-600">
                    Pendientes a revisar
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-slate-500">
                      {onlyPending
                        ? "No hay pendientes en el período"
                        : "No hay empleados en el período"}
                    </td>
                  </tr>
                ) : (
                  visible.map(({ employee: e, summary: s }) => (
                    <tr
                      key={e.id}
                      className="border-t border-slate-100 hover:bg-slate-50 cursor-pointer"
                      onClick={() => onOpenEmployee(e.id)}
                    >
                      <td className="p-3 text-slate-800 font-medium">
                        {e.last_name}, {e.first_name}
                      </td>
                      <td className="p-3 text-slate-700">
                        {e.position || "-"}
                      </td>
                      <td className="p-3 text-right tabular-nums text-slate-700">
                        {s.days}
                      </td>
                      <td className="p-3 text-right tabular-nums font-semibold text-slate-900">
                        {formatMinutes(s.minutes)}
                      </td>
                      <td className="p-3 text-right tabular-nums text-emerald-700">
                        {s.extraMinutes ? formatMinutes(s.extraMinutes) : "—"}
                      </td>
                      <td
                        className={utils.cn(
                          "p-3 text-right tabular-nums",
                          s.late ? "text-amber-700 font-medium" : "text-slate-400",
                        )}
                        title={s.late ? `${s.lateMinutes} min en total` : undefined}
                      >
                        {s.late || "—"}
                      </td>
                      <td
                        className={utils.cn(
                          "p-3 text-right tabular-nums",
                          s.absences ? "text-red-600 font-medium" : "text-slate-400",
                        )}
                      >
                        {s.absences || "—"}
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-1">
                          {s.missingOut > 0 && (
                            <span
                              className={pill(
                                "border-amber-200 bg-amber-50 text-amber-700",
                              )}
                            >
                              {s.missingOut} sin egreso
                            </span>
                          )}
                          {s.missingIn > 0 && (
                            <span
                              className={pill(
                                "border-amber-200 bg-amber-50 text-amber-700",
                              )}
                            >
                              {s.missingIn} sin ingreso
                            </span>
                          )}
                          {s.declared > 0 && (
                            <span
                              className={pill(
                                "border-orange-200 bg-orange-50 text-orange-700",
                              )}
                            >
                              {s.declared} declarado
                              {s.declared === 1 ? "" : "s"}
                            </span>
                          )}
                          {s.manual > 0 && (
                            <span
                              className={pill(
                                "border-violet-200 bg-violet-50 text-violet-700",
                              )}
                            >
                              {s.manual} corregido{s.manual === 1 ? "" : "s"}
                            </span>
                          )}
                          {s.inProgress > 0 && (
                            <span
                              className={pill(
                                "border-sky-200 bg-sky-50 text-sky-700",
                              )}
                            >
                              En curso
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function Card({ label, value, className }) {
  return (
    <div className="bg-white border rounded-lg p-4 shadow-sm">
      <p className="text-xs text-gray-500 uppercase tracking-wide">{label}</p>
      <p
        className={utils.cn(
          "text-xl font-bold mt-1 text-slate-800 tabular-nums",
          className,
        )}
      >
        {value}
      </p>
    </div>
  );
}
