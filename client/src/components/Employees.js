import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { DateTime } from "luxon";
import { ArrowLeftIcon } from "@heroicons/react/24/solid";
import { Eye } from "lucide-react";
import * as XLSX from "xlsx-js-style";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Input } from "./common/Input";
import Button from "./common/Button";
import FormActions from "./common/FormActions";
import Spinner from "./common/Spinner";
import { Dialog, DialogContent, DialogTitle } from "./common/Dialog";
import AttendanceReport from "./AttendanceReport";
import EmployeeDetailDialog, { Pill, expiryStatus, normalize, seniority } from "./EmployeeDetailDialog";
import * as utils from "../utils/utils";
import { fetchEmployees, createEmployee } from "../apis/api.employees";
import { queryEmployeesKey } from "../apis/queryKeys";

const STATUS_FILTERS = [
  { value: "active", label: "Activos" },
  { value: "terminated", label: "De baja" },
  { value: "all", label: "Todos" },
];

const VIEWS = [
  { value: "records", label: "Legajos" },
  { value: "hours", label: "Horas" },
];

const emptyForm = () => ({
  first_name: "",
  last_name: "",
  position: "",
  hire_date: DateTime.now().toFormat("yyyy-MM-dd"),
  dni: "",
});

function exportToExcel(list) {
  const headers = [
    "Apellido",
    "Nombre",
    "Posición",
    "Fecha de alta",
    "Antigüedad",
    "Fecha de baja",
    "Motivo de baja",
    "DNI",
    "CUIL",
    "Fecha de nacimiento",
    "Teléfono",
    "Email",
    "Dirección",
    "Localidad",
    "Obra social",
    "Convenio",
    "Categoría",
    "Contacto de emergencia",
    "Tel. emergencia",
    "Talle remera",
    "Talle pantalón",
    "Talle calzado",
  ];
  const rows = list.map((e) => [
    e.last_name,
    e.first_name,
    e.position || "",
    e.hire_date ? utils.formatDate(e.hire_date) : "",
    seniority(e.hire_date, e.termination_date),
    e.termination_date ? utils.formatDate(e.termination_date) : "",
    e.termination_reason || "",
    e.dni || "",
    e.cuil || "",
    e.birth_date ? utils.formatDate(e.birth_date) : "",
    e.phone || "",
    e.email || "",
    e.address || "",
    e.city || "",
    e.health_insurance || "",
    e.labor_agreement || "",
    e.category || "",
    [e.emergency_contact_name, e.emergency_contact_relationship].filter(Boolean).join(" - "),
    e.emergency_contact_phone || "",
    e.shirt_size || "",
    e.pants_size || "",
    e.shoe_size || "",
  ]);

  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  headers.forEach((_, i) => {
    const cell = sheet[XLSX.utils.encode_cell({ r: 0, c: i })];
    if (cell) {
      cell.s = {
        font: { bold: true },
        fill: { patternType: "solid", fgColor: { rgb: "FFE8E8E8" } },
      };
    }
  });
  sheet["!cols"] = headers.map((h) => ({ wch: Math.max(12, h.length + 2) }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Empleados");
  XLSX.writeFile(workbook, `empleados-${DateTime.now().toFormat("yyyy-MM-dd")}.xlsx`);
}

export default function Employees() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("active");
  const [positionFilter, setPositionFilter] = useState("");
  const [detail, setDetail] = useState(null);
  const [view, setView] = useState("records"); // records | hours

  const [formOpen, setFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({ defaultValues: emptyForm() });

  const { data: res, isLoading, isError, error } = useQuery({
    queryKey: queryEmployeesKey(),
    queryFn: fetchEmployees,
  });
  const all = useMemo(() => res?.data || [], [res]);

  const positions = useMemo(
    () =>
      [...new Set(all.map((e) => (e.position || "").trim()).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b)
      ),
    [all]
  );

  const active = all.filter((e) => !e.termination_date);
  const studyAlerts = active.filter((e) => expiryStatus(e.study_expires_at)).length;

  const list = useMemo(() => {
    const term = normalize(search.trim());
    return all.filter((e) => {
      if (statusFilter === "active" && e.termination_date) return false;
      if (statusFilter === "terminated" && !e.termination_date) return false;
      if (positionFilter && (e.position || "").trim() !== positionFilter) return false;
      if (!term) return true;
      const haystack = normalize(
        `${e.first_name} ${e.last_name} ${e.last_name} ${e.first_name} ${e.dni || ""} ${e.cuil || ""}`
      );
      return haystack.includes(term);
    });
  }, [all, search, statusFilter, positionFilter]);

  const openCreate = () => {
    reset(emptyForm());
    setSaveError(null);
    setFormOpen(true);
  };

  const onSubmitCreate = async (data) => {
    setIsSaving(true);
    setSaveError(null);
    try {
      const created = await createEmployee(data);
      queryClient.invalidateQueries({ queryKey: queryEmployeesKey() });
      setFormOpen(false);
      // Abrimos el legajo recién creado para seguir cargando sus datos.
      setDetail({ employee: created, tab: "personal" });
    } catch (e) {
      setSaveError(e.message || "Error al guardar");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <div className="w-full flex items-center gap-2 pb-4 pl-2 pt-4 bg-gray-50 border-b border-b-gray-200 shadow-md mb-2">
        <div className="flex gap-2 items-center justify-between text-xl font-bold text-center pl-2 w-full mr-2">
          <div className="flex gap-2 items-center cursor-pointer" onClick={() => navigate("/")}>
            <ArrowLeftIcon className="h-5 w-5 cursor-pointer" />
            <div>Empleados</div>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            {view === "records" && (
              <Button
                variant="outlined"
                size="sm"
                onClick={() => exportToExcel(list)}
                disabled={list.length === 0}
              >
                Exportar Excel
              </Button>
            )}
            <Button variant="alternative" size="sm" onClick={openCreate}>
              Nuevo Empleado
            </Button>
          </div>
        </div>
      </div>

      <div className="px-4 h-full overflow-auto pb-28">
        <div className="flex gap-1 mt-4 border-b border-slate-200">
          {VIEWS.map((v) => (
            <button
              key={v.value}
              type="button"
              onClick={() => setView(v.value)}
              className={utils.cn(
                "px-4 py-2 text-sm border-b-2 -mb-px",
                view === v.value
                  ? "border-blue-500 text-blue-600 font-semibold"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              )}
            >
              {v.label}
            </button>
          ))}
        </div>

        {view === "hours" ? (
          <div className="my-4">
            <AttendanceReport
              onOpenEmployee={(id) => {
                const employee = all.find((e) => e.id === id);
                if (employee) setDetail({ employee, tab: "attendance" });
              }}
            />
          </div>
        ) : (
          <>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-4">
          <div className="bg-white border rounded-lg p-4 shadow-sm">
            <p className="text-xs text-gray-500 uppercase tracking-wide">Activos</p>
            <p className="text-xl font-bold mt-1 text-slate-800">{active.length}</p>
          </div>
          <div className="bg-white border rounded-lg p-4 shadow-sm">
            <p className="text-xs text-gray-500 uppercase tracking-wide">De baja</p>
            <p className="text-xl font-bold mt-1 text-slate-800">{all.length - active.length}</p>
          </div>
          <div className="bg-white border rounded-lg p-4 shadow-sm">
            <p className="text-xs text-gray-500 uppercase tracking-wide">
              Estudios vencidos o por vencer
            </p>
            <p
              className={utils.cn(
                "text-xl font-bold mt-1",
                studyAlerts > 0 ? "text-amber-600" : "text-green-600"
              )}
            >
              {studyAlerts}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 mb-4">
          <input
            type="search"
            placeholder="Buscar por nombre, apellido o DNI…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="border rounded px-2 py-1.5 text-sm bg-white flex-1 min-w-[10rem] max-w-md"
          />
          <select
            className="border rounded px-2 py-1.5 text-sm bg-white"
            value={positionFilter}
            onChange={(e) => setPositionFilter(e.target.value)}
          >
            <option value="">Todas las posiciones</option>
            {positions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select
            className="border rounded px-2 py-1.5 text-sm bg-white"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            {STATUS_FILTERS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : isError ? (
          <p className="text-sm text-red-600 py-6 text-center">{error?.message}</p>
        ) : (
          <div className="not-prose bg-slate-50 rounded-xl overflow-hidden border border-slate-200">
            <div className="pl-3 py-2 text-sm text-slate-600">Total: {list.length} empleado(s)</div>
            <div className="overflow-x-auto bg-white">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-left">
                    <th className="p-3 font-medium text-slate-600">Apellido y nombre</th>
                    <th className="p-3 font-medium text-slate-600">Posición</th>
                    <th className="p-3 font-medium text-slate-600 w-32">Fecha de alta</th>
                    <th className="p-3 font-medium text-slate-600 w-40">Antigüedad</th>
                    <th className="p-3 font-medium text-slate-600 w-44">Estado</th>
                    <th className="p-3 font-medium text-slate-600 text-right w-16"></th>
                  </tr>
                </thead>
                <tbody>
                  {list.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-500">
                        {all.length === 0
                          ? "Todavía no hay empleados cargados"
                          : "No hay empleados que coincidan con los filtros"}
                      </td>
                    </tr>
                  ) : (
                    list.map((e) => {
                      const expiry = e.termination_date ? null : expiryStatus(e.study_expires_at);
                      return (
                        <tr
                          key={e.id}
                          className="border-t border-slate-100 hover:bg-slate-50 cursor-pointer"
                          onClick={() => setDetail({ employee: e, tab: "record" })}
                        >
                          <td className="p-3 text-slate-800 font-medium">
                            {e.last_name}, {e.first_name}
                          </td>
                          <td className="p-3 text-slate-700">{e.position || "-"}</td>
                          <td className="p-3 text-slate-700 whitespace-nowrap">
                            {utils.formatDate(e.hire_date)}
                          </td>
                          <td className="p-3 text-slate-600 whitespace-nowrap">
                            {seniority(e.hire_date, e.termination_date)}
                          </td>
                          <td className="p-3">
                            <div className="flex flex-wrap gap-1">
                              {e.termination_date ? (
                                <Pill className="border-slate-300 bg-slate-100 text-slate-600">
                                  Baja {utils.formatDate(e.termination_date)}
                                </Pill>
                              ) : (
                                <Pill className="border-emerald-200 bg-emerald-50 text-emerald-700">
                                  Activo
                                </Pill>
                              )}
                              {expiry && (
                                <button
                                  type="button"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    setDetail({ employee: e, tab: "studies" });
                                  }}
                                >
                                  <Pill
                                    className={
                                      expiry === "expired"
                                        ? "border-red-200 bg-red-50 text-red-700"
                                        : "border-amber-200 bg-amber-50 text-amber-700"
                                    }
                                  >
                                    {expiry === "expired" ? "Estudio vencido" : "Estudio por vencer"}
                                  </Pill>
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="p-1 text-right">
                            <button
                              type="button"
                              className="inline-flex items-center justify-center min-h-10 min-w-10 p-2 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setDetail({ employee: e, tab: "record" });
                              }}
                              title="Ver legajo"
                              aria-label="Ver legajo"
                            >
                              <Eye className="w-5 h-5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
          </>
        )}
      </div>

      <Dialog open={formOpen} onOpenChange={(open) => !open && !isSaving && setFormOpen(false)}>
        <DialogContent className="w-[95vw] max-w-md p-6 flex flex-col gap-4">
          <DialogTitle className="text-lg font-semibold text-slate-800">Nuevo empleado</DialogTitle>
          <form onSubmit={handleSubmit(onSubmitCreate)} className="flex flex-col gap-3">
            <Input
              label="Nombre *"
              type="text"
              {...register("first_name", {
                validate: (v) => v.trim().length > 0 || "Ingresá el nombre",
              })}
              intent={errors.first_name ? "danger" : "default"}
              helperText={errors.first_name?.message}
            />
            <Input
              label="Apellido *"
              type="text"
              {...register("last_name", {
                validate: (v) => v.trim().length > 0 || "Ingresá el apellido",
              })}
              intent={errors.last_name ? "danger" : "default"}
              helperText={errors.last_name?.message}
            />
            <Input
              label="Posición"
              type="text"
              list="employee-positions-new"
              placeholder="Ej: Operario, Administrativo…"
              {...register("position")}
            />
            <datalist id="employee-positions-new">
              {positions.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
            <Input
              label="Fecha de alta *"
              type="date"
              {...register("hire_date", { required: "Ingresá la fecha de alta" })}
              intent={errors.hire_date ? "danger" : "default"}
              helperText={errors.hire_date?.message}
            />
            <Input label="DNI" type="text" inputMode="numeric" {...register("dni")} />
            <p className="text-xs text-slate-500">
              Después de guardar se abre el legajo para completar el resto de los datos.
            </p>
            <FormActions
              className="pt-2"
              equalWidth
              onCancel={() => setFormOpen(false)}
              isLoading={isSaving}
              submitLabel="Guardar"
              loadingLabel="Guardando…"
            />
            {saveError && <p className="text-sm text-red-600">{saveError}</p>}
          </form>
        </DialogContent>
      </Dialog>

      <EmployeeDetailDialog
        employeeId={detail?.employee?.id || null}
        initialEmployee={detail?.employee}
        initialTab={detail?.tab || "record"}
        positions={positions}
        onOpenChange={(open) => !open && setDetail(null)}
      />
    </>
  );
}
