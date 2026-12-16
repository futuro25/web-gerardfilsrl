import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { DateTime } from "luxon";
import { ExternalLinkIcon, Eye, FileText, Image, Trash2 } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Input } from "./common/Input";
import Button from "./common/Button";
import Spinner from "./common/Spinner";
import { Dialog, DialogContent, DialogTitle } from "./common/Dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./common/Tabs";
import ConfirmDialog from "./common/ConfirmDialog";
import MovementDocumentUpload from "./MovementDocumentUpload";
import EmployeeAttendanceTab from "./EmployeeAttendanceTab";
import * as utils from "../utils/utils";
import {
  fetchEmployee,
  updateEmployee,
  deleteEmployee,
  uploadEmployeeFile,
  discardEmployeeUpload,
  fetchEmployeeFileUrl,
  fetchEmployeeFiles,
  createEmployeeFile,
  deleteEmployeeFile,
  fetchEmployeeNotes,
  createEmployeeNote,
  deleteEmployeeNote,
  fetchEmployeeLeaves,
  createEmployeeLeave,
  deleteEmployeeLeave,
} from "../apis/api.employees";
import {
  queryEmployeeKey,
  queryEmployeeFilesKey,
  queryEmployeeNotesKey,
  queryEmployeeLeavesKey,
} from "../apis/queryKeys";

export const STUDY_TYPES = {
  preocupacional: "Preocupacional",
  periodico: "Periódico",
  egreso: "Egreso",
  otro: "Otro",
};

export const STUDY_RESULTS = {
  apto: { label: "Apto", className: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  apto_con_observaciones: {
    label: "Apto con observaciones",
    className: "border-amber-200 bg-amber-50 text-amber-700",
  },
  no_apto: { label: "No apto", className: "border-red-200 bg-red-50 text-red-700" },
};

const NOTE_TYPES = {
  general: { label: "General", className: "border-slate-200 bg-slate-50 text-slate-600" },
  llamado_atencion: {
    label: "Llamado de atención",
    className: "border-amber-200 bg-amber-50 text-amber-700",
  },
  sancion: { label: "Sanción", className: "border-red-200 bg-red-50 text-red-700" },
  felicitacion: {
    label: "Felicitación",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
};

const LEAVE_TYPES = {
  enfermedad: "Enfermedad",
  accidente: "Accidente",
  vacaciones: "Vacaciones",
  estudio: "Examen / estudio",
  familiar: "Familiar",
  sin_goce: "Sin goce de sueldo",
  otra: "Otra",
};

// Mismo estilo que common/Input (etiqueta, borde y alto h-12) para que los
// selects y textareas queden alineados con los inputs en la misma fila.
const SELECT_CLASS =
  "w-full h-12 px-2 border border-gray-100 rounded bg-white text-gray-900 font-sans focus:outline-none focus:ring-slate-400 focus:border-slate-400";
// common/Input arma su label con cn() y tailwind-merge descarta text-xs-special
// (lo toma como color), así que en la práctica hereda el tamaño. Replicamos eso.
const LABEL_CLASS = utils.cn("text-xs-special font-sans text-gray-900 mb-2 block");
const TEXTAREA_CLASS =
  "w-full px-2 py-2 border border-gray-100 rounded bg-white text-gray-900 font-sans placeholder-gray-500 focus:outline-none focus:ring-slate-400 focus:border-slate-400";

const today = () => DateTime.now().toFormat("yyyy-MM-dd");

function toInputDate(value) {
  return value ? String(value).split("T")[0] : "";
}

export function seniority(hireDate, endDate) {
  if (!hireDate) return "-";
  const start = DateTime.fromISO(toInputDate(hireDate));
  const end = endDate ? DateTime.fromISO(toInputDate(endDate)) : DateTime.now();
  if (!start.isValid || end < start) return "-";
  const { years, months } = end.diff(start, ["years", "months"]).toObject();
  const y = Math.floor(years);
  const m = Math.floor(months);
  if (!y && !m) return "Menos de 1 mes";
  const parts = [];
  if (y) parts.push(`${y} ${y === 1 ? "año" : "años"}`);
  if (m) parts.push(`${m} ${m === 1 ? "mes" : "meses"}`);
  return parts.join(" y ");
}

// Para buscar sin distinguir mayúsculas ni acentos.
export function normalize(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

// "expired" | "soon" (próximos 30 días) | null
export function expiryStatus(expiresAt) {
  if (!expiresAt) return null;
  const d = DateTime.fromISO(toInputDate(expiresAt));
  const now = DateTime.now().startOf("day");
  if (d < now) return "expired";
  if (d <= now.plus({ days: 30 })) return "soon";
  return null;
}

export function Pill({ className, children }) {
  return (
    <span
      className={utils.cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        className
      )}
    >
      {children}
    </span>
  );
}

function ExpiryPill({ expiresAt }) {
  const status = expiryStatus(expiresAt);
  if (!expiresAt) return null;
  if (status === "expired")
    return (
      <Pill className="border-red-200 bg-red-50 text-red-700">
        Vencido el {utils.formatDate(expiresAt)}
      </Pill>
    );
  if (status === "soon")
    return (
      <Pill className="border-amber-200 bg-amber-50 text-amber-700">
        Vence el {utils.formatDate(expiresAt)}
      </Pill>
    );
  return (
    <Pill className="border-slate-200 bg-slate-50 text-slate-600">
      Vence el {utils.formatDate(expiresAt)}
    </Pill>
  );
}

// El enlace firmado se pide recién al hacer click. La ventana se abre antes del
// await para que el navegador no la bloquee como popup.
async function openFile(key) {
  const win = window.open("", "_blank");
  try {
    const { url } = await fetchEmployeeFileUrl(key);
    if (win) win.location.href = url;
    else window.open(url, "_blank");
  } catch (e) {
    if (win) win.close();
    alert(e.message || "No se pudo abrir el archivo");
  }
}

function FileLink({ fileKey, name }) {
  if (!fileKey) return null;
  return (
    <button
      type="button"
      onClick={() => openFile(fileKey)}
      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline min-w-0"
      title={name || "Ver archivo"}
    >
      <span className="truncate max-w-[14rem]">{name || "Ver archivo"}</span>
      <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" />
    </button>
  );
}

function DeleteRowButton({ onClick, label = "Eliminar" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center justify-center min-h-9 min-w-9 p-2 rounded-md text-red-500 hover:bg-red-50 hover:text-red-700 shrink-0"
      title={label}
      aria-label={label}
    >
      <Trash2 className="w-4 h-4" />
    </button>
  );
}

function SectionTitle({ children }) {
  return (
    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide col-span-full mt-2">
      {children}
    </h3>
  );
}

function EmptyState({ children }) {
  return <p className="text-sm text-slate-500 text-center py-6">{children}</p>;
}

// ---------------------------------------------------------------------------
// Datos personales
// ---------------------------------------------------------------------------

const PERSONAL_DEFAULTS = {
  first_name: "",
  last_name: "",
  position: "",
  hire_date: "",
  dni: "",
  cuil: "",
  birth_date: "",
  address: "",
  city: "",
  phone: "",
  email: "",
  emergency_contact_name: "",
  emergency_contact_phone: "",
  emergency_contact_relationship: "",
  health_insurance: "",
  cbu: "",
  labor_agreement: "",
  category: "",
  shirt_size: "",
  pants_size: "",
  shoe_size: "",
  notes: "",
  termination_date: "",
  termination_reason: "",
  attendance_pin: "",
};

function employeeToForm(employee) {
  const form = { ...PERSONAL_DEFAULTS };
  Object.keys(form).forEach((key) => {
    const value = employee?.[key];
    if (value == null) return;
    form[key] = ["hire_date", "birth_date", "termination_date"].includes(key)
      ? toInputDate(value)
      : String(value);
  });
  return form;
}

function PersonalDataTab({ employee, positions, onSaved, onDeleted }) {
  const queryClient = useQueryClient();
  const [saveError, setSaveError] = useState(null);
  const [savedAt, setSavedAt] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isDirty },
  } = useForm({ defaultValues: employeeToForm(employee) });

  useEffect(() => {
    // keepDirtyValues: si se refresca el empleado no se pisan cambios sin guardar.
    reset(employeeToForm(employee), { keepDirtyValues: true });
  }, [employee, reset]);

  const terminationDate = watch("termination_date");

  const saveMut = useMutation({
    mutationFn: (data) => updateEmployee({ id: employee.id, ...data }),
    onSuccess: (data) => {
      queryClient.setQueryData(queryEmployeeKey(employee.id), data);
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      setSavedAt(Date.now());
      onSaved?.(data);
    },
    onError: (e) => setSaveError(e.message || "Error al guardar"),
  });

  const deleteMut = useMutation({
    mutationFn: () => deleteEmployee(employee.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      setConfirmDelete(false);
      onDeleted?.();
    },
  });

  const onSubmit = (data) => {
    setSaveError(null);
    setSavedAt(null);
    saveMut.mutate(data);
  };

  const field = (name, label, props = {}) => (
    <Input label={label} type="text" {...register(name)} {...props} />
  );

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <SectionTitle>Datos laborales</SectionTitle>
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
        {field("position", "Posición", { list: "employee-positions" })}
        <Input
          label="Fecha de alta *"
          type="date"
          {...register("hire_date", { required: "Ingresá la fecha de alta" })}
          intent={errors.hire_date ? "danger" : "default"}
          helperText={errors.hire_date?.message}
        />
        {field("labor_agreement", "Convenio")}
        {field("category", "Categoría")}
        <Input
          label="PIN de fichaje"
          type="text"
          inputMode="numeric"
          maxLength={4}
          autoComplete="off"
          placeholder="4 dígitos"
          {...register("attendance_pin", {
            validate: (v) => !v || /^\d{4}$/.test(v) || "Tiene que ser de 4 dígitos",
          })}
          intent={errors.attendance_pin ? "danger" : "default"}
          helperText={errors.attendance_pin?.message || "Lo usa para fichar en /fichar"}
        />

        <SectionTitle>Identificación</SectionTitle>
        {field("dni", "DNI", { inputMode: "numeric" })}
        {field("cuil", "CUIL", { inputMode: "numeric", placeholder: "Sin guiones" })}
        <Input label="Fecha de nacimiento" type="date" {...register("birth_date")} />
        {field("health_insurance", "Obra social")}
        {field("cbu", "CBU", { inputMode: "numeric" })}

        <SectionTitle>Contacto</SectionTitle>
        {field("phone", "Teléfono", { type: "tel" })}
        {field("email", "Email", { type: "email" })}
        {field("address", "Dirección")}
        {field("city", "Localidad")}

        <SectionTitle>Contacto de emergencia</SectionTitle>
        {field("emergency_contact_name", "Nombre")}
        {field("emergency_contact_phone", "Teléfono", { type: "tel" })}
        {field("emergency_contact_relationship", "Vínculo", { placeholder: "Ej: madre, pareja…" })}

        <SectionTitle>Talles</SectionTitle>
        <div className="grid grid-cols-3 gap-3 col-span-full">
          {field("shirt_size", "Remera / camisa")}
          {field("pants_size", "Pantalón")}
          {field("shoe_size", "Calzado")}
        </div>

        <div className="col-span-full">
          <label className={LABEL_CLASS}>Notas generales</label>
          <textarea rows={3} className={TEXTAREA_CLASS} {...register("notes")} />
        </div>

        <SectionTitle>Baja</SectionTitle>
        <Input label="Fecha de baja" type="date" {...register("termination_date")} />
        {field("termination_reason", "Motivo de baja", {
          disabled: !terminationDate,
          placeholder: terminationDate ? "Renuncia, despido, etc." : "Cargá primero la fecha",
        })}
      </div>

      <datalist id="employee-positions">
        {positions.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
        <Button
          type="button"
          variant="destructive-outlined"
          size="sm"
          onClick={() => setConfirmDelete(true)}
        >
          Eliminar empleado
        </Button>
        <div className="ml-auto flex items-center gap-3">
          {savedAt && !isDirty && <span className="text-xs text-emerald-600">Guardado</span>}
          {saveError && <span className="text-xs text-red-600">{saveError}</span>}
          <Button type="submit" variant="alternative" disabled={saveMut.isPending || !isDirty}>
            {saveMut.isPending ? "Guardando…" : "Guardar cambios"}
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={(open) => !open && !deleteMut.isPending && setConfirmDelete(false)}
        title="¿Eliminar empleado?"
        description="Se elimina junto con todo su legajo, incluidos los archivos adjuntos (estudios, documentación y certificados). Esta acción no se puede deshacer. Si el empleado dejó de trabajar, usá la fecha de baja en lugar de eliminarlo."
        confirmLabel="Eliminar"
        variant="destructive"
        isLoading={deleteMut.isPending}
        onConfirm={() => deleteMut.mutateAsync()}
      >
        <span className="text-slate-800 font-medium">
          {employee.last_name}, {employee.first_name}
        </span>
        {deleteMut.isError && (
          <p className="text-sm text-red-600 mt-2">{deleteMut.error?.message}</p>
        )}
      </ConfirmDialog>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Formularios de carga. Se usan en la pestaña de cada tipo y en "Legajo".
// Cada uno se monta al abrirse, así que arranca siempre vacío.
// ---------------------------------------------------------------------------

function FormButtons({ onCancel, isSaving, savingLabel, submitLabel = "Guardar" }) {
  return (
    <div className="flex justify-end gap-2">
      {onCancel && (
        <Button type="button" variant="outlined" size="sm" onClick={onCancel} disabled={isSaving}>
          Cancelar
        </Button>
      )}
      <Button type="submit" variant="alternative" size="sm" disabled={isSaving}>
        {isSaving ? savingLabel : submitLabel}
      </Button>
    </div>
  );
}

const FORM_BOX = "flex flex-col gap-3 bg-slate-50 border border-slate-200 rounded-lg p-4";

// Estudios (kind = "study") y documentación (kind = "document").
function FileForm({ employeeId, kind, onDone, onCancel, className }) {
  const queryClient = useQueryClient();
  const isStudy = kind === "study";
  const uploadRef = useRef(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const { register, handleSubmit } = useForm({
    defaultValues: {
      title: "",
      study_type: "preocupacional",
      result: "apto",
      file_date: today(),
      expires_at: "",
    },
  });

  const onSubmit = async (data) => {
    const file = uploadRef.current?.getImageFile();
    if (!file) {
      setSaveError("Seleccioná un archivo");
      return;
    }
    if (!isStudy && !data.title.trim()) {
      setSaveError("Ingresá una descripción");
      return;
    }
    setIsSaving(true);
    setSaveError(null);
    let uploaded = null;
    try {
      uploaded = await uploadEmployeeFile(file);
      await createEmployeeFile({
        employeeId,
        kind,
        title: data.title,
        study_type: isStudy ? data.study_type : null,
        result: isStudy ? data.result : null,
        file_date: data.file_date,
        expires_at: data.expires_at,
        file_key: uploaded.key,
        original_name: uploaded.original_name,
        content_type: uploaded.content_type,
      });
      queryClient.invalidateQueries({ queryKey: queryEmployeeFilesKey(employeeId, kind) });
      if (isStudy) queryClient.invalidateQueries({ queryKey: ["employees"] });
      onDone?.();
    } catch (e) {
      // Si el archivo se subió pero el registro no se guardó, no lo dejamos en R2.
      if (uploaded?.key) discardEmployeeUpload(uploaded.key).catch(() => {});
      setSaveError(e.message || "Error al guardar");
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className={className ?? FORM_BOX}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {isStudy ? (
          <>
            <div>
              <label className={LABEL_CLASS}>Tipo de estudio</label>
              <select className={SELECT_CLASS} {...register("study_type")}>
                {Object.entries(STUDY_TYPES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS}>Resultado</label>
              <select className={SELECT_CLASS} {...register("result")}>
                {Object.entries(STUDY_RESULTS).map(([value, { label }]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-full">
              <Input
                label="Descripción (opcional)"
                type="text"
                placeholder="Ej: Audiometría, placa de tórax…"
                {...register("title")}
              />
            </div>
          </>
        ) : (
          <div className="col-span-full">
            <Input
              label="Descripción *"
              type="text"
              placeholder="Ej: DNI, alta temprana, contrato, constancia de CBU…"
              {...register("title")}
            />
          </div>
        )}
        <Input
          label={isStudy ? "Fecha del estudio" : "Fecha del documento"}
          type="date"
          {...register("file_date")}
        />
        <Input label="Vencimiento (opcional)" type="date" {...register("expires_at")} />
      </div>
      <MovementDocumentUpload
        ref={uploadRef}
        label="Archivo *"
        hint="Arrastrá el archivo acá o hacé click para subir"
      />
      {saveError && <p className="text-sm text-red-600">{saveError}</p>}
      <FormButtons onCancel={onCancel} isSaving={isSaving} savingLabel="Subiendo…" />
    </form>
  );
}

function LeaveForm({ employeeId, onDone, onCancel, className }) {
  const queryClient = useQueryClient();
  const uploadRef = useRef(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const { register, handleSubmit } = useForm({
    defaultValues: { leave_type: "enfermedad", start_date: today(), end_date: "", description: "" },
  });

  const onSubmit = async (data) => {
    if (data.end_date && data.end_date < data.start_date) {
      setSaveError("La fecha hasta no puede ser anterior a la fecha desde");
      return;
    }
    setIsSaving(true);
    setSaveError(null);
    let uploaded = null;
    try {
      const file = uploadRef.current?.getImageFile();
      if (file) uploaded = await uploadEmployeeFile(file);
      await createEmployeeLeave({
        employeeId,
        ...data,
        ...(uploaded
          ? {
              file_key: uploaded.key,
              original_name: uploaded.original_name,
              content_type: uploaded.content_type,
            }
          : {}),
      });
      queryClient.invalidateQueries({ queryKey: queryEmployeeLeavesKey(employeeId) });
      onDone?.();
    } catch (e) {
      if (uploaded?.key) discardEmployeeUpload(uploaded.key).catch(() => {});
      setSaveError(e.message || "Error al guardar");
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className={className ?? FORM_BOX}>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className={LABEL_CLASS}>Tipo</label>
          <select className={SELECT_CLASS} {...register("leave_type")}>
            {Object.entries(LEAVE_TYPES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <Input label="Desde *" type="date" {...register("start_date", { required: true })} />
        <Input label="Hasta" type="date" {...register("end_date")} />
      </div>
      <div>
        <label className={LABEL_CLASS}>Detalle (opcional)</label>
        <textarea rows={2} className={TEXTAREA_CLASS} {...register("description")} />
      </div>
      <MovementDocumentUpload
        ref={uploadRef}
        label="Certificado (opcional)"
        hint="Arrastrá el certificado acá o hacé click para subir"
      />
      {saveError && <p className="text-sm text-red-600">{saveError}</p>}
      <FormButtons onCancel={onCancel} isSaving={isSaving} savingLabel="Guardando…" />
    </form>
  );
}

function NoteForm({ employeeId, onDone, onCancel, className }) {
  const queryClient = useQueryClient();
  const [saveError, setSaveError] = useState(null);
  const emptyForm = { date: today(), note_type: "general", text: "" };
  const { register, handleSubmit, reset } = useForm({ defaultValues: emptyForm });

  const createMut = useMutation({
    mutationFn: (data) => createEmployeeNote({ employeeId, ...data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryEmployeeNotesKey(employeeId) });
      reset(emptyForm);
      onDone?.();
    },
    onError: (e) => setSaveError(e.message || "Error al guardar"),
  });

  const onSubmit = (data) => {
    if (!data.text.trim()) {
      setSaveError("Escribí la observación");
      return;
    }
    setSaveError(null);
    createMut.mutate(data);
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className={className ?? FORM_BOX}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input label="Fecha" type="date" {...register("date", { required: true })} />
        <div>
          <label className={LABEL_CLASS}>Tipo</label>
          <select className={SELECT_CLASS} {...register("note_type")}>
            {Object.entries(NOTE_TYPES).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className={LABEL_CLASS}>Observación</label>
        <textarea
          rows={3}
          className={TEXTAREA_CLASS}
          placeholder="Escribí la nota…"
          {...register("text")}
        />
      </div>
      {saveError && <p className="text-sm text-red-600">{saveError}</p>}
      <FormButtons
        onCancel={onCancel}
        isSaving={createMut.isPending}
        savingLabel="Guardando…"
        submitLabel={onCancel ? "Guardar" : "Agregar observación"}
      />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Estudios y documentación (mismo componente, distinto "kind")
// ---------------------------------------------------------------------------

function FilesTab({ employeeId, kind }) {
  const queryClient = useQueryClient();
  const isStudy = kind === "study";
  const [formOpen, setFormOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const queryKey = queryEmployeeFilesKey(employeeId, kind);
  const { data: res, isLoading } = useQuery({
    queryKey,
    queryFn: () => fetchEmployeeFiles({ employeeId, kind }),
  });
  const list = res?.data || [];

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey });
    if (isStudy) queryClient.invalidateQueries({ queryKey: ["employees"] });
  };

  const deleteMut = useMutation({
    mutationFn: (id) => deleteEmployeeFile({ employeeId, id }),
    onSuccess: () => {
      invalidate();
      setDeleteTarget(null);
    },
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600">
          {list.length} {isStudy ? "estudio(s)" : "documento(s)"}
        </p>
        {!formOpen && (
          <Button variant="alternative" size="sm" onClick={() => setFormOpen(true)}>
            {isStudy ? "Agregar estudio" : "Agregar documento"}
          </Button>
        )}
      </div>

      {formOpen && (
        <FileForm
          employeeId={employeeId}
          kind={kind}
          onDone={() => setFormOpen(false)}
          onCancel={() => setFormOpen(false)}
        />
      )}

      {isLoading ? (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      ) : list.length === 0 ? (
        <EmptyState>
          {isStudy ? "Todavía no hay estudios cargados." : "Todavía no hay documentación cargada."}
        </EmptyState>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
          {list.map((f) => (
            <li key={f.id} className="flex items-start gap-3 p-3">
              <div className="flex flex-col gap-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-slate-800">
                    {isStudy ? STUDY_TYPES[f.study_type] || "Estudio" : f.title}
                  </span>
                  {isStudy && f.result && (
                    <Pill className={STUDY_RESULTS[f.result]?.className}>
                      {STUDY_RESULTS[f.result]?.label}
                    </Pill>
                  )}
                  <ExpiryPill expiresAt={f.expires_at} />
                </div>
                {isStudy && f.title && <span className="text-xs text-slate-600">{f.title}</span>}
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  {f.file_date && <span>{utils.formatDate(f.file_date)}</span>}
                  <FileLink fileKey={f.file_key} name={f.original_name} />
                </div>
              </div>
              <DeleteRowButton onClick={() => setDeleteTarget(f)} />
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && !deleteMut.isPending && setDeleteTarget(null)}
        title={isStudy ? "¿Eliminar estudio?" : "¿Eliminar documento?"}
        description="También se elimina el archivo adjunto. Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        variant="destructive"
        isLoading={deleteMut.isPending}
        onConfirm={() => deleteMut.mutateAsync(deleteTarget.id)}
      >
        {deleteTarget && (
          <span className="text-slate-800 font-medium">
            {isStudy ? STUDY_TYPES[deleteTarget.study_type] : deleteTarget.title}
            {deleteTarget.file_date ? ` · ${utils.formatDate(deleteTarget.file_date)}` : ""}
          </span>
        )}
        {deleteMut.isError && (
          <p className="text-sm text-red-600 mt-2">{deleteMut.error?.message}</p>
        )}
      </ConfirmDialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Licencias / ausencias
// ---------------------------------------------------------------------------

function leaveDays(start, end) {
  if (!start) return null;
  const s = DateTime.fromISO(toInputDate(start));
  const e = end ? DateTime.fromISO(toInputDate(end)) : null;
  if (!e) return null;
  return Math.round(e.diff(s, "days").days) + 1;
}

function LeavesTab({ employeeId }) {
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const queryKey = queryEmployeeLeavesKey(employeeId);
  const { data: res, isLoading } = useQuery({
    queryKey,
    queryFn: () => fetchEmployeeLeaves(employeeId),
  });
  const list = res?.data || [];

  const deleteMut = useMutation({
    mutationFn: (id) => deleteEmployeeLeave({ employeeId, id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
      setDeleteTarget(null);
    },
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-600">{list.length} licencia(s)</p>
        {!formOpen && (
          <Button variant="alternative" size="sm" onClick={() => setFormOpen(true)}>
            Agregar licencia
          </Button>
        )}
      </div>

      {formOpen && (
        <LeaveForm
          employeeId={employeeId}
          onDone={() => setFormOpen(false)}
          onCancel={() => setFormOpen(false)}
        />
      )}

      {isLoading ? (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      ) : list.length === 0 ? (
        <EmptyState>No hay licencias registradas.</EmptyState>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
          {list.map((l) => {
            const days = leaveDays(l.start_date, l.end_date);
            return (
              <li key={l.id} className="flex items-start gap-3 p-3">
                <div className="flex flex-col gap-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-slate-800">
                      {LEAVE_TYPES[l.leave_type] || l.leave_type}
                    </span>
                    <span className="text-xs text-slate-500">
                      {utils.formatDate(l.start_date)}
                      {l.end_date ? ` al ${utils.formatDate(l.end_date)}` : " · sin fecha de fin"}
                      {days ? ` (${days} ${days === 1 ? "día" : "días"})` : ""}
                    </span>
                  </div>
                  {l.description && (
                    <p className="text-xs text-slate-600 whitespace-pre-wrap">{l.description}</p>
                  )}
                  <FileLink fileKey={l.file_key} name={l.original_name} />
                </div>
                <DeleteRowButton onClick={() => setDeleteTarget(l)} />
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && !deleteMut.isPending && setDeleteTarget(null)}
        title="¿Eliminar licencia?"
        description={
          deleteTarget?.file_key
            ? "También se elimina el certificado adjunto. Esta acción no se puede deshacer."
            : "Esta acción no se puede deshacer."
        }
        confirmLabel="Eliminar"
        variant="destructive"
        isLoading={deleteMut.isPending}
        onConfirm={() => deleteMut.mutateAsync(deleteTarget.id)}
      >
        {deleteTarget && (
          <span className="text-slate-800 font-medium">
            {LEAVE_TYPES[deleteTarget.leave_type]} · {utils.formatDate(deleteTarget.start_date)}
          </span>
        )}
        {deleteMut.isError && (
          <p className="text-sm text-red-600 mt-2">{deleteMut.error?.message}</p>
        )}
      </ConfirmDialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Observaciones (libro de notas)
// ---------------------------------------------------------------------------

function NotesTab({ employeeId }) {
  const queryClient = useQueryClient();
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [typeFilter, setTypeFilter] = useState("");

  const queryKey = queryEmployeeNotesKey(employeeId);
  const { data: res, isLoading } = useQuery({
    queryKey,
    queryFn: () => fetchEmployeeNotes(employeeId),
  });
  const all = res?.data || [];
  const list = typeFilter ? all.filter((n) => n.note_type === typeFilter) : all;

  const deleteMut = useMutation({
    mutationFn: (id) => deleteEmployeeNote({ employeeId, id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
      setDeleteTarget(null);
    },
  });

  return (
    <div className="flex flex-col gap-3">
      <NoteForm employeeId={employeeId} />

      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-slate-600">{list.length} observación(es)</p>
        <select
          className="border rounded px-2 py-1.5 text-sm bg-white"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
        >
          <option value="">Todos los tipos</option>
          {Object.entries(NOTE_TYPES).map(([value, { label }]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      ) : list.length === 0 ? (
        <EmptyState>No hay observaciones registradas.</EmptyState>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((n) => (
            <li key={n.id} className="flex items-start gap-3 bg-white border border-slate-200 rounded-lg p-3">
              <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-800">
                    {utils.formatDate(n.date)}
                  </span>
                  <Pill className={NOTE_TYPES[n.note_type]?.className}>
                    {NOTE_TYPES[n.note_type]?.label || n.note_type}
                  </Pill>
                  {n.username && <span className="text-xs text-slate-400">por {n.username}</span>}
                </div>
                <p className="text-sm text-slate-700 whitespace-pre-wrap break-words">{n.text}</p>
              </div>
              <DeleteRowButton onClick={() => setDeleteTarget(n)} />
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && !deleteMut.isPending && setDeleteTarget(null)}
        title="¿Eliminar observación?"
        description="Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        variant="destructive"
        isLoading={deleteMut.isPending}
        onConfirm={() => deleteMut.mutateAsync(deleteTarget.id)}
      >
        {deleteTarget && (
          <span className="text-slate-800 text-sm line-clamp-3">{deleteTarget.text}</span>
        )}
        {deleteMut.isError && (
          <p className="text-sm text-red-600 mt-2">{deleteMut.error?.message}</p>
        )}
      </ConfirmDialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Legajo: todos los registros del empleado en una sola tabla. Desde acá se
// puede cargar cualquier tipo de registro; el borrado se hace en su pestaña.
// ---------------------------------------------------------------------------

const PAGE_SIZES = [10, 25, 50];

const NEW_RECORD_TYPES = {
  study: "Estudio médico",
  document: "Documentación",
  leave: "Licencia / ausencia",
  note: "Observación",
};

function NewRecordForm({ employeeId, onDone, onCancel }) {
  const [type, setType] = useState("study");
  const props = { employeeId, onDone, onCancel, className: "flex flex-col gap-3" };
  return (
    <div className={FORM_BOX}>
      <h3 className="text-sm font-semibold text-slate-800">Nuevo registro</h3>
      <div className="sm:w-1/2 sm:pr-1.5">
        <label className={LABEL_CLASS} htmlFor="new-record-type">
          Tipo de registro
        </label>
        <select
          id="new-record-type"
          className={SELECT_CLASS}
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          {Object.entries(NEW_RECORD_TYPES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {/* key: al cambiar de tipo el formulario arranca de cero. */}
      {(type === "study" || type === "document") && (
        <FileForm key={type} kind={type} {...props} />
      )}
      {type === "leave" && <LeaveForm key={type} {...props} />}
      {type === "note" && <NoteForm key={type} {...props} />}
    </div>
  );
}

function buildRecords({ studies, documents, leaves, notes }) {
  const records = [
    ...studies.map((f) => ({
      id: `study-${f.id}`,
      tab: "studies",
      type: `Estudio médico - ${STUDY_TYPES[f.study_type] || "Otro"}`,
      date: f.file_date,
      info: f.title,
      pill: STUDY_RESULTS[f.result],
      expiresAt: f.expires_at,
      file: f,
    })),
    ...documents.map((f) => ({
      id: `document-${f.id}`,
      tab: "documents",
      type: "Documentación",
      date: f.file_date,
      info: f.title,
      expiresAt: f.expires_at,
      file: f,
    })),
    ...leaves.map((l) => {
      const days = leaveDays(l.start_date, l.end_date);
      const period = l.end_date
        ? `Hasta ${utils.formatDate(l.end_date)} (${days} ${days === 1 ? "día" : "días"})`
        : "Sin fecha de fin";
      return {
        id: `leave-${l.id}`,
        tab: "leaves",
        type: `Licencia - ${LEAVE_TYPES[l.leave_type] || l.leave_type}`,
        date: l.start_date,
        info: [period, l.description].filter(Boolean).join(" · "),
        file: l.file_key ? l : null,
      };
    }),
    ...notes.map((n) => ({
      id: `note-${n.id}`,
      tab: "notes",
      type: `Observación - ${NOTE_TYPES[n.note_type]?.label || n.note_type}`,
      date: n.date,
      info: n.text,
      file: null,
    })),
  ];
  // Más nuevos primero; los que no tienen fecha quedan al final.
  return records.sort((a, b) => toInputDate(b.date).localeCompare(toInputDate(a.date)));
}

function RecordTab({ employeeId, onOpenTab }) {
  const [formOpen, setFormOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [page, setPage] = useState(1);

  const studiesQ = useQuery({
    queryKey: queryEmployeeFilesKey(employeeId, "study"),
    queryFn: () => fetchEmployeeFiles({ employeeId, kind: "study" }),
  });
  const documentsQ = useQuery({
    queryKey: queryEmployeeFilesKey(employeeId, "document"),
    queryFn: () => fetchEmployeeFiles({ employeeId, kind: "document" }),
  });
  const leavesQ = useQuery({
    queryKey: queryEmployeeLeavesKey(employeeId),
    queryFn: () => fetchEmployeeLeaves(employeeId),
  });
  const notesQ = useQuery({
    queryKey: queryEmployeeNotesKey(employeeId),
    queryFn: () => fetchEmployeeNotes(employeeId),
  });
  const queries = [studiesQ, documentsQ, leavesQ, notesQ];
  const failed = queries.find((q) => q.isError);

  const all = useMemo(
    () =>
      buildRecords({
        studies: studiesQ.data?.data || [],
        documents: documentsQ.data?.data || [],
        leaves: leavesQ.data?.data || [],
        notes: notesQ.data?.data || [],
      }),
    [studiesQ.data, documentsQ.data, leavesQ.data, notesQ.data]
  );
  const types = useMemo(
    () => [...new Set(all.map((r) => r.type))].sort((a, b) => a.localeCompare(b)),
    [all]
  );

  const term = normalize(search.trim());
  const list = all.filter(
    (r) =>
      (!typeFilter || r.type === typeFilter) &&
      (!term ||
        normalize(
          `${r.type} ${r.date ? utils.formatDate(r.date) : ""} ${r.info || ""} ${r.pill?.label || ""}`
        ).includes(term))
  );

  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const from = (currentPage - 1) * pageSize;
  const rows = list.slice(from, from + pageSize);
  // Hasta 5 números de página alrededor de la actual.
  const firstPage = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
  const pages = Array.from({ length: Math.min(5, totalPages) }, (_, i) => firstPage + i);

  if (queries.some((q) => q.isLoading)) {
    return (
      <div className="flex justify-center py-6">
        <Spinner />
      </div>
    );
  }
  if (failed) {
    return <p className="text-sm text-red-600 py-6 text-center">{failed.error?.message}</p>;
  }

  const filterClass = "border border-slate-200 rounded px-2 py-1.5 text-sm bg-white";
  const pageClass =
    "min-h-9 min-w-9 px-2 text-sm text-blue-600 hover:bg-slate-100 disabled:text-slate-400 disabled:hover:bg-transparent";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-end gap-3">
        {saved && !formOpen && <span className="text-xs text-emerald-600">Registro guardado</span>}
        {!formOpen && (
          <Button
            variant="alternative"
            size="sm"
            onClick={() => {
              setSaved(false);
              setFormOpen(true);
            }}
          >
            Nuevo registro
          </Button>
        )}
      </div>

      {formOpen && (
        <NewRecordForm
          employeeId={employeeId}
          onDone={() => {
            setFormOpen(false);
            setSaved(true);
            setPage(1);
          }}
          onCancel={() => setFormOpen(false)}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Mostrar
          <select
            className={filterClass}
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          registros
        </label>
        <input
          type="search"
          placeholder="Buscar…"
          aria-label="Buscar en el legajo"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className={utils.cn(filterClass, "w-full sm:w-64")}
        />
      </div>

      <label className="flex items-center gap-3 bg-slate-100 rounded px-3 py-2 text-sm text-slate-600">
        <span className="shrink-0">Tipo de documento</span>
        <select
          className={utils.cn(filterClass, "w-full max-w-xs min-w-0")}
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Todos</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>

      <div className="not-prose overflow-x-auto border-y border-slate-200">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left text-slate-800 border-b-2 border-slate-200">
              <th className="p-3 font-semibold w-28">Fecha</th>
              <th className="p-3 font-semibold sm:whitespace-nowrap">Tipo de documento</th>
              <th className="p-3 font-semibold">Información adicional</th>
              <th className="p-3 font-semibold text-center w-24">Visualizar</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-6 text-center text-slate-500">
                  {all.length === 0
                    ? "Todavía no hay registros en el legajo"
                    : "No hay registros que coincidan con los filtros"}
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const isImage = r.file?.content_type?.startsWith("image/");
                const Icon = !r.file ? Eye : isImage ? Image : FileText;
                const label = r.file ? `Ver archivo: ${r.file.original_name || r.type}` : "Ver detalle";
                return (
                  <tr key={r.id} className="border-t border-slate-100 odd:bg-slate-50">
                    <td className="px-3 py-1.5 text-slate-700 whitespace-nowrap">
                      {r.date ? utils.formatDate(r.date) : "-"}
                    </td>
                    <td className="px-3 py-1.5 text-slate-800 sm:whitespace-nowrap">{r.type}</td>
                    <td className="px-3 py-1.5 text-slate-600">
                      <div className="flex flex-wrap items-center gap-2">
                        {r.info && (
                          <span className="line-clamp-2 break-words" title={r.info}>
                            {r.info}
                          </span>
                        )}
                        {r.pill && <Pill className={r.pill.className}>{r.pill.label}</Pill>}
                        <ExpiryPill expiresAt={r.expiresAt} />
                      </div>
                    </td>
                    <td className="px-3 py-1 text-center">
                      <button
                        type="button"
                        onClick={() => (r.file ? openFile(r.file.file_key) : onOpenTab(r.tab))}
                        className="inline-flex items-center justify-center min-h-9 min-w-9 rounded-md text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                        title={label}
                        aria-label={label}
                      >
                        <Icon className="w-5 h-5" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          {list.length === 0
            ? "0 registros"
            : `Mostrando ${from + 1} a ${from + rows.length} de ${list.length} registros`}
        </p>
        {totalPages > 1 && (
          <nav
            aria-label="Páginas del legajo"
            className="flex items-center border border-slate-200 rounded overflow-hidden"
          >
            <button
              type="button"
              className={pageClass}
              disabled={currentPage === 1}
              onClick={() => setPage(currentPage - 1)}
            >
              Anterior
            </button>
            {pages.map((n) => (
              <button
                key={n}
                type="button"
                aria-current={n === currentPage ? "page" : undefined}
                className={utils.cn(
                  pageClass,
                  n === currentPage && "bg-blue-600 text-white hover:bg-blue-600"
                )}
                onClick={() => setPage(n)}
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              className={pageClass}
              disabled={currentPage === totalPages}
              onClick={() => setPage(currentPage + 1)}
            >
              Siguiente
            </button>
          </nav>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dialog
// ---------------------------------------------------------------------------

const TAB_TRIGGER =
  "flex-1 sm:flex-none rounded-none border-b-2 border-transparent px-3 py-2 text-slate-500 data-[state=active]:border-blue-500 data-[state=active]:text-blue-600 data-[state=active]:font-semibold";

export default function EmployeeDetailDialog({
  employeeId,
  initialEmployee,
  positions = [],
  initialTab = "record",
  onOpenChange,
}) {
  const [tab, setTab] = useState(initialTab);

  useEffect(() => {
    if (employeeId) setTab(initialTab);
  }, [employeeId, initialTab]);

  const { data: employee, isLoading, isError, error } = useQuery({
    queryKey: queryEmployeeKey(employeeId),
    queryFn: () => fetchEmployee(employeeId),
    enabled: Boolean(employeeId),
    initialData: initialEmployee?.id === employeeId ? initialEmployee : undefined,
  });

  const isTerminated = Boolean(employee?.termination_date);

  return (
    <Dialog open={Boolean(employeeId)} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[95vw] max-w-4xl h-[90vh] p-0 flex flex-col overflow-hidden"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="flex items-start justify-between gap-2 px-6 pt-5 pb-3">
          <div className="min-w-0">
            <DialogTitle className="text-lg font-semibold text-slate-800 truncate">
              {employee ? `${employee.last_name}, ${employee.first_name}` : "Empleado"}
            </DialogTitle>
            {employee && (
              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500">
                {employee.position && <span>{employee.position}</span>}
                <span>
                  Alta {utils.formatDate(employee.hire_date)} ·{" "}
                  {seniority(employee.hire_date, employee.termination_date)}
                </span>
                {isTerminated ? (
                  <Pill className="border-slate-300 bg-slate-100 text-slate-600">
                    Baja {utils.formatDate(employee.termination_date)}
                  </Pill>
                ) : (
                  <Pill className="border-emerald-200 bg-emerald-50 text-emerald-700">Activo</Pill>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            className="text-slate-400 hover:text-slate-600 text-sm shrink-0 mt-1"
            onClick={() => onOpenChange(false)}
          >
            Cerrar
          </button>
        </div>

        {isLoading && !employee ? (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        ) : isError ? (
          <p className="text-sm text-red-600 px-6">{error?.message}</p>
        ) : employee ? (
          <Tabs value={tab} onValueChange={setTab} className="flex flex-col min-h-0 flex-1">
            <TabsList className="flex h-auto w-full justify-start overflow-x-auto rounded-none border-b border-slate-200 bg-transparent p-0 px-4">
              <TabsTrigger value="record" className={TAB_TRIGGER}>
                Legajo
              </TabsTrigger>
              <TabsTrigger value="personal" className={TAB_TRIGGER}>
                Datos personales
              </TabsTrigger>
              <TabsTrigger value="studies" className={TAB_TRIGGER}>
                Estudios Médicos
              </TabsTrigger>
              <TabsTrigger value="documents" className={TAB_TRIGGER}>
                Documentación
              </TabsTrigger>
              <TabsTrigger value="leaves" className={TAB_TRIGGER}>
                Licencias
              </TabsTrigger>
              <TabsTrigger value="notes" className={TAB_TRIGGER}>
                Observaciones
              </TabsTrigger>
              <TabsTrigger value="attendance" className={TAB_TRIGGER}>
                Asistencia
              </TabsTrigger>
            </TabsList>
            <div className="flex-1 overflow-y-auto px-6 py-4">
              <TabsContent value="record">
                <RecordTab key={employee.id} employeeId={employee.id} onOpenTab={setTab} />
              </TabsContent>
              <TabsContent value="personal">
                <PersonalDataTab
                  employee={employee}
                  positions={positions}
                  onDeleted={() => onOpenChange(false)}
                />
              </TabsContent>
              <TabsContent value="studies">
                <FilesTab employeeId={employee.id} kind="study" />
              </TabsContent>
              <TabsContent value="documents">
                <FilesTab employeeId={employee.id} kind="document" />
              </TabsContent>
              <TabsContent value="leaves">
                <LeavesTab employeeId={employee.id} />
              </TabsContent>
              <TabsContent value="notes">
                <NotesTab employeeId={employee.id} />
              </TabsContent>
              <TabsContent value="attendance">
                <EmployeeAttendanceTab key={employee.id} employeeId={employee.id} employee={employee} />
              </TabsContent>
            </div>
          </Tabs>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
