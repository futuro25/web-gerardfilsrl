import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeftIcon } from "@heroicons/react/24/solid";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Button from "./common/Button";
import Spinner from "./common/Spinner";
import { Dialog, DialogContent, DialogTitle } from "./common/Dialog";
import * as utils from "../utils/utils";
import {
  fetchReconciliation,
  runReconciliationAction,
  undoReconciliationDecision,
} from "../apis/api.reconciliation";
import { useSuppliersQuery } from "../apis/api.suppliers";
import { queryReconciliationKey } from "../apis/queryKeys";

const TYPE_META = {
  duplicate: { label: "Duplicado", plural: "Duplicados", pill: "bg-red-50 text-red-700 border-red-200" },
  difference: { label: "Diferencia", plural: "Diferencias", pill: "bg-amber-50 text-amber-700 border-amber-200" },
  bank_only: { label: "En banco, no en sistema", plural: "En banco, no en sistema", pill: "bg-blue-50 text-blue-700 border-blue-200" },
  system_only: { label: "En sistema, no en banco", plural: "En sistema, no en banco", pill: "bg-violet-50 text-violet-700 border-violet-200" },
  fees: { label: "Gastos bancarios", plural: "Gastos bancarios", pill: "bg-slate-100 text-slate-700 border-slate-200" },
};
const TYPE_ORDER = ["duplicate", "difference", "bank_only", "system_only", "fees"];

const SUBTYPE_LABELS = {
  prov: "Proveedor distinto",
  dif: "Importe distinto",
  cent: "Diferencia de centavos",
  fecha: "Fecha distinta",
};

const ACTION_LABELS = {
  link: "Vinculado",
  accept_diff: "Diferencia aceptada",
  keep_both: "Conservar todos",
  ignore_line: "Línea ignorada",
  pending: "Pendiente",
  drop: "Baja",
  fix: "Ajuste",
  create: "Alta",
  migrate: "Migración Cashflow",
  arca: "Corrección ARCA",
};

const EXPENSE_OPTIONS = [
  { value: "GASTOS_BANCARIOS", label: "Gastos bancarios" },
  { value: "IMPUESTOS", label: "Impuestos" },
  { value: "PAGO_HABERES", label: "Pago de haberes" },
  { value: "SERVICIOS", label: "Servicios" },
  { value: "TRANSFERENCIA_CUENTAS_PROPIAS", label: "Transferencia a cuentas propias" },
  { value: "OTRO", label: "Otro" },
];

const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function monthLabel(m) {
  const [y, mm] = m.split("-");
  return `${MONTHS[Number(mm) - 1]} ${y}`;
}

function bankLabel(b) {
  return b === "GALICIA" ? "Galicia" : b === "PROVINCIA" ? "Provincia" : b || "Sin banco";
}

function money(v) {
  return utils.formatAmount(v || 0);
}

function signedMoney(v) {
  return (v < 0 ? "-" : "+") + money(Math.abs(v)).replace(/^-/, "");
}

/** Modo de baja por defecto de un registro, igual que el listado de duplicados. */
function defaultDropMode(rec) {
  if (rec.kind === "MOV") return "movement";
  if (rec.origin === "Cashflow") return "op_and_cashflow";
  return "op";
}

function dropModeLabel(rec, mode) {
  if (rec.kind === "MOV") return "el movimiento (y sus cheques, si tiene)";
  if (mode === "op_and_cashflow") return "la OP y su egreso de Cashflow";
  if (mode === "op_and_invoice") return "la OP, su factura y el movimiento de la factura";
  return "solo la OP (la factura vuelve a quedar pendiente de pago)";
}

// ---------------------------------------------------------------- small pieces

function Pill({ className, children }) {
  return (
    <span className={utils.cn("inline-flex items-center px-2 py-0.5 text-xs border rounded-full whitespace-nowrap", className)}>
      {children}
    </span>
  );
}

function LinesTable({ lines, selectable, selected, onToggle }) {
  if (!lines?.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-400">
            {selectable && <th className="w-6" />}
            <th className="py-1 pr-2 font-normal">Banco</th>
            <th className="py-1 pr-2 font-normal">Fecha</th>
            <th className="py-1 pr-2 font-normal">Descripción</th>
            <th className="py-1 pr-2 font-normal text-right">Importe</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.key} className="border-t border-slate-100 align-top">
              {selectable && (
                <td className="py-1">
                  <input type="checkbox" checked={selected?.includes(l.key)} onChange={() => onToggle(l.key)} />
                </td>
              )}
              <td className="py-1 pr-2 whitespace-nowrap">{bankLabel(l.bank)}</td>
              <td className="py-1 pr-2 whitespace-nowrap">{utils.formatDate(l.date)}</td>
              <td className="py-1 pr-2">
                <div>{l.desc}</div>
                {(l.who || l.cuit) && (
                  <div className="text-xs text-slate-500">
                    {l.who}
                    {l.cuit ? ` · CUIT ${l.cuit}` : ""}
                  </div>
                )}
              </td>
              <td className={utils.cn("py-1 pr-2 text-right whitespace-nowrap font-medium", l.amt < 0 ? "text-red-600" : "text-emerald-600")}>
                {signedMoney(l.amt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RecordsTable({ records, keep, selectable, selected, onToggle, tags }) {
  if (!records?.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-400">
            {selectable && <th className="w-6" />}
            <th className="py-1 pr-2 font-normal">Registro</th>
            <th className="py-1 pr-2 font-normal">Fecha</th>
            <th className="py-1 pr-2 font-normal">Proveedor / detalle</th>
            <th className="py-1 pr-2 font-normal">Comprobante</th>
            <th className="py-1 pr-2 font-normal">Pago</th>
            <th className="py-1 pr-2 font-normal text-right">Importe</th>
          </tr>
        </thead>
        <tbody>
          {records.map((r) => (
            <tr key={r.key} className="border-t border-slate-100 align-top">
              {selectable && (
                <td className="py-1">
                  <input type="checkbox" checked={selected?.includes(r.key)} onChange={() => onToggle(r.key)} />
                </td>
              )}
              <td className="py-1 pr-2 whitespace-nowrap">
                <div className="font-medium">{r.label}</div>
                <div className="text-xs text-slate-500">{r.origin}</div>
                {keep !== undefined && keep !== null && (
                  <div className={utils.cn("text-xs font-semibold", r.key === keep ? "text-emerald-600" : "text-red-600")}>
                    {r.key === keep ? "queda" : "baja"}
                  </div>
                )}
                {tags?.[r.key] && <div className="text-xs text-slate-500">{tags[r.key]}</div>}
              </td>
              <td className="py-1 pr-2 whitespace-nowrap">{utils.formatDate(r.date)}</td>
              <td className="py-1 pr-2">
                <div>{r.who}</div>
                {r.cuit && <div className="text-xs text-slate-500">CUIT {r.cuit}</div>}
              </td>
              <td className="py-1 pr-2 text-xs">
                {r.doc}
                {r.attach && <span className="ml-1 text-slate-400">(adjunto)</span>}
              </td>
              <td className="py-1 pr-2 text-xs whitespace-nowrap">
                {r.method}
                {r.chqno ? ` ${r.chqno}` : ""}
                <div className="text-slate-500">{bankLabel(r.bank)}</div>
              </td>
              <td className={utils.cn("py-1 pr-2 text-right whitespace-nowrap font-medium", r.amt < 0 ? "text-red-600" : "text-emerald-600")}>
                {signedMoney(r.amt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SupplierPicker({ suppliers, value, onChange, preferCuit }) {
  const [filter, setFilter] = useState("");
  const list = useMemo(() => {
    const f = filter.trim().toUpperCase();
    const digits = (x) => String(x || "").replace(/\D/g, "");
    return (suppliers || [])
      .filter((s) => !s.deleted_at)
      .filter((s) => {
        if (!f) return true;
        return (
          String(s.fantasy_name || s.name || "").toUpperCase().includes(f) ||
          digits(s.cuit).includes(f.replace(/\D/g, "") || "~")
        );
      })
      .sort((a, b) => {
        const pa = preferCuit && digits(a.cuit) === preferCuit ? 0 : 1;
        const pb = preferCuit && digits(b.cuit) === preferCuit ? 0 : 1;
        return pa - pb || String(a.fantasy_name || a.name).localeCompare(String(b.fantasy_name || b.name));
      })
      .slice(0, 200);
  }, [suppliers, filter, preferCuit]);
  return (
    <div className="flex flex-col gap-1">
      <input
        className="border border-slate-200 rounded p-2 text-sm"
        placeholder="Buscar proveedor por nombre o CUIT"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <select
        className="border border-slate-200 rounded p-2 text-sm bg-white"
        value={value || ""}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
      >
        <option value="">Sin cambiar</option>
        {list.map((s) => (
          <option key={s.id} value={s.id}>
            {s.fantasy_name || s.name} {s.cuit ? `· ${s.cuit}` : ""}
          </option>
        ))}
      </select>
    </div>
  );
}

// ---------------------------------------------------------------- action dialog

function ActionDialog({ state, onClose, onDone, suppliers }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [form, setForm] = useState(() => {
    const init = { ...(state?.initial || {}) };
    // Si el CUIT del banco es de un proveedor cargado, viene elegido.
    if (state?.preferCuit && !init.supplier_id && state.fields?.includes("expense")) {
      const s = (suppliers || []).find((x) => String(x.cuit || "").replace(/\D/g, "") === state.preferCuit);
      if (s) init.supplier_id = s.id;
    }
    return init;
  });
  if (!state) return null;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    if (state.requireNote && !note.trim()) {
      setErr("Escribí el motivo");
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      const body = state.build({ ...form, note: note.trim() || null });
      const r = await runReconciliationAction(body);
      onDone(r.message || "Listo");
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="w-[95vw] max-w-2xl p-6" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogTitle className="text-base font-semibold text-slate-900">{state.title}</DialogTitle>
        {state.description && <p className="text-sm text-slate-600 mt-2 whitespace-pre-line">{state.description}</p>}

        {state.fields?.includes("expense") && (
          <div className="mt-4 grid gap-3">
            {state.lineAmount < 0 && (
              <label className="text-sm">
                <div className="text-slate-500 mb-1">Concepto del egreso</div>
                <select
                  className="border border-slate-200 rounded p-2 text-sm bg-white w-full"
                  value={form.expense_category || ""}
                  onChange={(e) => set("expense_category", e.target.value)}
                >
                  <option value="">Elegir…</option>
                  {EXPENSE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="text-sm">
              <div className="text-slate-500 mb-1">Detalle</div>
              <input
                className="border border-slate-200 rounded p-2 text-sm w-full"
                value={form.description || ""}
                onChange={(e) => set("description", e.target.value)}
              />
            </label>
            {state.lineAmount < 0 && ["OTRO", "SERVICIOS"].includes(form.expense_category) && (
              <label className="text-sm">
                <div className="text-slate-500 mb-1">Proveedor{form.expense_category === "SERVICIOS" ? "" : " (opcional)"}</div>
                <SupplierPicker
                  suppliers={suppliers}
                  value={form.supplier_id}
                  onChange={(v) => set("supplier_id", v)}
                  preferCuit={state.preferCuit}
                />
              </label>
            )}
            {state.lineAmount < 0 && form.expense_category === "SERVICIOS" && (
              <label className="text-sm">
                <div className="text-slate-500 mb-1">Número de factura</div>
                <input
                  className="border border-slate-200 rounded p-2 text-sm w-full"
                  value={form.invoice_number || ""}
                  onChange={(e) => set("invoice_number", e.target.value)}
                />
              </label>
            )}
          </div>
        )}

        {state.fields?.includes("fix") && (
          <div className="mt-4 grid sm:grid-cols-2 gap-3">
            <label className="text-sm flex gap-2 items-start">
              <input type="checkbox" className="mt-1" checked={!!form.use_amount} onChange={(e) => set("use_amount", e.target.checked)} />
              <span>
                Importe
                <input
                  type="number"
                  step="0.01"
                  className="border border-slate-200 rounded p-2 text-sm w-full mt-1"
                  value={form.amount ?? ""}
                  onChange={(e) => set("amount", e.target.value)}
                />
              </span>
            </label>
            <label className="text-sm flex gap-2 items-start">
              <input type="checkbox" className="mt-1" checked={!!form.use_date} onChange={(e) => set("use_date", e.target.checked)} />
              <span className="w-full">
                Fecha
                <input
                  type="date"
                  className="border border-slate-200 rounded p-2 text-sm w-full mt-1"
                  value={form.date ?? ""}
                  onChange={(e) => set("date", e.target.value)}
                />
              </span>
            </label>
            <label className="text-sm flex gap-2 items-start">
              <input type="checkbox" className="mt-1" checked={!!form.use_bank} onChange={(e) => set("use_bank", e.target.checked)} />
              <span className="w-full">
                Banco
                <select
                  className="border border-slate-200 rounded p-2 text-sm bg-white w-full mt-1"
                  value={form.bank || ""}
                  onChange={(e) => set("bank", e.target.value)}
                >
                  <option value="GALICIA">Galicia</option>
                  <option value="PROVINCIA">Provincia</option>
                </select>
              </span>
            </label>
            <div className="text-sm sm:col-span-2">
              <div className="mb-1">Proveedor</div>
              <SupplierPicker
                suppliers={suppliers}
                value={form.supplier_id}
                onChange={(v) => set("supplier_id", v)}
                preferCuit={state.preferCuit}
              />
            </div>
          </div>
        )}

        {state.fields?.includes("modes") && (
          <div className="mt-4 grid gap-2">
            {state.records.map((r) => (
              <label key={r.key} className="text-sm flex flex-col gap-1">
                <span className="font-medium">
                  {r.label} · {r.origin}
                </span>
                {r.kind === "OP" ? (
                  <select
                    className="border border-slate-200 rounded p-2 text-sm bg-white"
                    value={form.modes?.[r.key] || defaultDropMode(r)}
                    onChange={(e) => set("modes", { ...(form.modes || {}), [r.key]: e.target.value })}
                  >
                    {r.origin === "Cashflow" && <option value="op_and_cashflow">Dar de baja la OP y su egreso de Cashflow</option>}
                    <option value="op">Dar de baja solo la OP</option>
                    {r.origin === "Control" && <option value="op_and_invoice">Dar de baja la OP y su factura</option>}
                  </select>
                ) : (
                  <span className="text-slate-500">Se da de baja {dropModeLabel(r)}.</span>
                )}
              </label>
            ))}
          </div>
        )}

        {state.children}

        <label className="block text-sm mt-4">
          <div className="text-slate-500 mb-1">{state.requireNote ? "Motivo (obligatorio)" : "Nota (opcional)"}</div>
          <textarea
            className="border border-slate-200 rounded p-2 text-sm w-full"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>

        {err && <div className="mt-3 p-2 rounded bg-red-50 text-red-700 text-sm">{err}</div>}

        <div className="flex gap-2 mt-5">
          <Button variant="outlined" className="flex-1" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button variant={state.destructive ? "destructive" : "default"} className="flex-1" disabled={busy} onClick={submit}>
            {busy ? "Guardando…" : state.confirmLabel || "Confirmar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- issue card

function IssueCard({ issue, data, disabled, openAction }) {
  const meta = TYPE_META[issue.type];
  const bankLine = issue.lines?.[0];
  const record = issue.records?.[0];
  const base = { bank: issue.bank };

  const actions = [];

  if (issue.type === "duplicate") {
    const recs = issue.records;
    if (issue.keep) {
      const drops = recs.filter((r) => r.key !== issue.keep);
      const keep = recs.find((r) => r.key === issue.keep);
      actions.push({
        label: `Dar de baja ${drops.map((r) => r.label).join(", ")}`,
        variant: "destructive",
        onClick: () =>
          openAction({
            title: `Dar de baja ${drops.map((r) => r.label).join(", ")}`,
            description: `Queda ${keep.label} (${keep.origin}). Elegí qué se da de baja de cada registro. Es una baja lógica y se puede deshacer desde Historial.`,
            fields: ["modes"],
            records: drops,
            initial: { modes: Object.fromEntries(drops.map((r) => [r.key, issue.drop_mode?.[r.key] || defaultDropMode(r)])) },
            destructive: true,
            confirmLabel: "Dar de baja",
            build: (f) => ({
              ...base,
              action: "drop",
              record_keys: drops.map((r) => r.key),
              line_keys: issue.lines.map((l) => l.key),
              modes: f.modes,
              note: f.note,
            }),
          }),
      });
    }
    for (const r of recs) {
      if (issue.keep && r.key === issue.keep) continue;
      const others = recs.filter((x) => x.key !== r.key);
      actions.push({
        label: `Quedarme con ${r.label}`,
        variant: "outlined",
        onClick: () =>
          openAction({
            title: `Quedarme con ${r.label}`,
            description: `Queda ${r.label} (${r.origin}) y se dan de baja ${others.map((x) => x.label).join(", ")}.`,
            fields: ["modes"],
            records: others,
            initial: { modes: Object.fromEntries(others.map((x) => [x.key, defaultDropMode(x)])) },
            destructive: true,
            confirmLabel: "Dar de baja",
            build: (f) => ({
              ...base,
              action: "drop",
              record_keys: others.map((x) => x.key),
              line_keys: issue.lines.map((l) => l.key),
              modes: f.modes,
              note: f.note,
            }),
          }),
      });
    }
    actions.push({
      label: "No es duplicado: conservar todos",
      variant: "outlined",
      onClick: () =>
        openAction({
          title: "Conservar todos los registros",
          description: "Se marcan como pagos distintos y no vuelven a aparecer como duplicado.",
          requireNote: true,
          build: (f) => ({ ...base, action: "keep_both", record_keys: recs.map((x) => x.key), note: f.note }),
        }),
    });
  }

  if (issue.type === "difference") {
    const bankTotal = issue.bank_total;
    const single = issue.records.length === 1;
    const lineCuit = issue.lines.find((l) => l.cuit)?.cuit;
    if (single) {
      actions.push({
        label: "Ajustar el sistema al banco",
        variant: "default",
        onClick: () =>
          openAction({
            title: `Ajustar ${record.label} al extracto`,
            description: `Marcá lo que querés cambiar. Banco: ${issue.lines
              .map((l) => `${utils.formatDate(l.date)} ${money(Math.abs(l.amt))}`)
              .join(" + ")}${lineCuit ? ` · CUIT ${lineCuit}` : ""}.`,
            fields: ["fix"],
            preferCuit: lineCuit,
            initial: {
              amount: Math.abs(bankTotal).toFixed(2),
              use_amount: ["dif", "cent"].includes(issue.subtype),
              date: issue.lines[issue.lines.length - 1].date,
              use_date: issue.subtype === "fecha",
              bank: issue.bank,
              use_bank: false,
            },
            confirmLabel: "Ajustar",
            build: (f) => ({
              ...base,
              action: "fix",
              record_keys: [record.key],
              line_keys: issue.lines.map((l) => l.key),
              fields: {
                amount: f.use_amount ? f.amount : null,
                date: f.use_date ? f.date : null,
                bank: f.use_bank ? f.bank : null,
                supplier_id: f.supplier_id || null,
              },
              note: f.note,
            }),
          }),
      });
    }
    actions.push({
      label: "Aceptar como está",
      variant: "outlined",
      onClick: () =>
        openAction({
          title: "Aceptar la diferencia",
          description: "El registro queda conciliado con esta línea del banco sin cambiar nada.",
          requireNote: issue.subtype !== "cent",
          build: (f) => ({
            ...base,
            action: "accept_diff",
            record_keys: issue.records.map((r) => r.key),
            line_keys: issue.lines.map((l) => l.key),
            note: f.note,
          }),
        }),
    });
  }

  if (issue.type === "bank_only") {
    const sugg = (issue.suggestions || []).map((k) => data.records[k]).filter(Boolean);
    actions.push({
      label: bankLine.amt < 0 ? "Cargar egreso" : "Cargar ingreso",
      variant: "default",
      onClick: () =>
        openAction({
          title: `Cargar ${bankLine.amt < 0 ? "egreso" : "ingreso"} de ${money(Math.abs(bankLine.amt))}`,
          description: `Se crea un movimiento en ${bankLabel(bankLine.bank)} con fecha ${utils.formatDate(
            bankLine.date
          )} y queda vinculado a esta línea. Si es el pago de una factura de proveedor, cargá la factura y la OP en Control y después usá "Vincular".`,
          fields: ["expense"],
          lineAmount: bankLine.amt,
          preferCuit: bankLine.cuit,
          initial: {
            description: [bankLine.desc, bankLine.who].filter(Boolean).join(" "),
            expense_category: /^(IMP|COM|IVA|PERCEP|INTERES|SELLOS)/.test(bankLine.desc) ? "GASTOS_BANCARIOS" : "",
          },
          confirmLabel: "Cargar",
          build: (f) => ({
            ...base,
            action: "create",
            line_keys: [bankLine.key],
            movement: {
              expense_category: f.expense_category,
              description: f.description,
              supplier_id: f.supplier_id,
              invoice_number: f.invoice_number,
            },
            note: f.note,
          }),
        }),
    });
    if (sugg.length) {
      actions.push({
        label: "Vincular con un registro",
        variant: "outlined",
        onClick: () =>
          openAction({
            title: "Vincular con un registro del sistema",
            description: "Registros sin línea del banco con importe, fecha o proveedor parecidos.",
            children: <LinkPicker kind="records" items={sugg} />,
            requireNote: false,
            build: (f) => ({ ...base, action: "link", line_keys: [bankLine.key], record_keys: [], note: f.note }),
          }),
      });
    }
    actions.push({
      label: "Ignorar",
      variant: "outlined",
      onClick: () =>
        openAction({
          title: "Ignorar esta línea del banco",
          description: "No se carga nada en el sistema. Indicá por qué (por ejemplo: movimiento que no corresponde a la empresa).",
          requireNote: true,
          build: (f) => ({ ...base, action: "ignore_line", line_keys: [bankLine.key], note: f.note }),
        }),
    });
  }

  if (issue.type === "system_only") {
    const sugg = (issue.suggestions || []).map((k) => data.lines[k]).filter(Boolean);
    if (sugg.length) {
      actions.push({
        label: "Vincular con el banco",
        variant: "default",
        onClick: () =>
          openAction({
            title: "Vincular con líneas del extracto",
            description: "Líneas del banco sin registro con importe, fecha o CUIT parecidos.",
            children: <LinkPicker kind="lines" items={sugg} />,
            build: (f) => ({ ...base, action: "link", record_keys: [record.key], line_keys: [], note: f.note }),
          }),
      });
    }
    actions.push({
      label: "Cambiar fecha o banco",
      variant: "outlined",
      onClick: () =>
        openAction({
          title: `Corregir ${record.label}`,
          description: "Por ejemplo, si el pago salió por otro banco o en otra fecha. El registro vuelve a cruzarse con el extracto.",
          fields: ["fix"],
          initial: { date: record.date, bank: record.bank === "GALICIA" ? "PROVINCIA" : "GALICIA", use_bank: true, amount: Math.abs(record.amt).toFixed(2) },
          confirmLabel: "Guardar",
          build: (f) => ({
            ...base,
            action: "fix",
            record_keys: [record.key],
            fields: {
              amount: f.use_amount ? f.amount : null,
              date: f.use_date ? f.date : null,
              bank: f.use_bank ? f.bank : null,
              supplier_id: f.supplier_id || null,
            },
            note: f.note,
          }),
        }),
    });
    actions.push({
      label: "Dejar pendiente",
      variant: "outlined",
      onClick: () =>
        openAction({
          title: "Dejar pendiente",
          description: "Por ejemplo, un cheque que todavía no se cobró. Sale de esta lista y queda en Pendientes.",
          requireNote: true,
          build: (f) => ({ ...base, action: "pending", record_keys: [record.key], note: f.note }),
        }),
    });
    actions.push({
      label: "Dar de baja",
      variant: "destructive-outlined",
      onClick: () =>
        openAction({
          title: `Dar de baja ${record.label}`,
          description: "El pago no existió. Es una baja lógica y se puede deshacer desde Historial.",
          fields: ["modes"],
          records: [record],
          initial: { modes: { [record.key]: defaultDropMode(record) } },
          destructive: true,
          requireNote: true,
          confirmLabel: "Dar de baja",
          build: (f) => ({ ...base, action: "drop", record_keys: [record.key], modes: f.modes, note: f.note }),
        }),
    });
  }

  if (issue.type === "fees") {
    actions.push({
      label: `Cargar ${money(Math.abs(issue.fee_diff))} de gastos bancarios`,
      variant: "default",
      onClick: () =>
        openAction({
          title: `Gastos bancarios ${bankLabel(issue.bank)} · ${monthLabel(issue.month)}`,
          description: `Se carga un ${issue.fee_diff < 0 ? "egreso" : "ingreso"} de ${money(
            Math.abs(issue.fee_diff)
          )} con fecha ${utils.formatDate(issue.date)}, por la diferencia entre el extracto y lo cargado.`,
          confirmLabel: "Cargar",
          build: (f) => ({
            ...base,
            action: "create_fee",
            fee: { bank: issue.bank, month: issue.month, amount: issue.fee_diff, date: issue.date },
            note: f.note,
          }),
        }),
    });
  }

  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-sm p-4 mb-3">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <Pill className={meta.pill}>{meta.label}</Pill>
        {issue.subtype && <Pill className="bg-white text-slate-600 border-slate-200">{SUBTYPE_LABELS[issue.subtype] || issue.subtype}</Pill>}
        <span className="text-sm text-slate-500">
          {bankLabel(issue.bank)} · {utils.formatDate(issue.date)}
        </span>
        <span className="ml-auto font-semibold">{money(issue.amount)}</span>
      </div>
      <div className="font-medium mb-2">{issue.title}</div>
      {issue.notes?.length > 0 && (
        <ul className="text-sm text-slate-600 list-disc pl-5 mb-3 space-y-0.5">
          {issue.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
      {issue.lines?.length > 0 && (
        <div className="mb-2">
          <div className="text-xs uppercase tracking-wide text-slate-400 mb-1">Extracto</div>
          <LinesTable lines={issue.lines} />
        </div>
      )}
      {issue.type === "fees" ? (
        <div className="text-sm text-slate-600 mb-2">
          {issue.fee_lines} líneas de impuestos y comisiones en el extracto por {money(Math.abs(issue.fee_bank))}; cargado en el sistema{" "}
          {money(Math.abs(issue.fee_system))}.
        </div>
      ) : (
        issue.records?.length > 0 && (
          <div className="mb-2">
            <div className="text-xs uppercase tracking-wide text-slate-400 mb-1">Sistema</div>
            <RecordsTable records={issue.records} keep={issue.type === "duplicate" ? issue.keep : undefined} />
          </div>
        )
      )}
      <div className="flex flex-wrap gap-2 mt-3">
        {actions.map((a) => (
          <Button
            key={a.label}
            size="sm"
            variant={a.variant}
            disabled={disabled}
            onClick={a.onClick}
          >
            {a.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

function LinkPicker({ kind, items }) {
  // Estado propio: el dialogo se monta aparte de la tarjeta.
  const [sel, setSel] = useState([]);
  const toggle = (k) => {
    const next = sel.includes(k) ? sel.filter((x) => x !== k) : [...sel, k];
    setSel(next);
    LinkPicker.current = next;
  };
  React.useEffect(() => {
    LinkPicker.current = [];
  }, []);
  return (
    <div className="mt-4 border border-slate-200 rounded p-2 max-h-72 overflow-auto">
      {kind === "records" ? (
        <RecordsTable records={items} selectable selected={sel} onToggle={toggle} />
      ) : (
        <LinesTable lines={items} selectable selected={sel} onToggle={toggle} />
      )}
    </div>
  );
}
LinkPicker.current = [];

// ---------------------------------------------------------------- page

export default function BankReconciliation() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [bank, setBank] = useState("");
  const [month, setMonth] = useState("");
  const [tab, setTab] = useState("all");
  const [dialog, setDialog] = useState(null);
  const [dialogKey, setDialogKey] = useState(0);
  const [flash, setFlash] = useState(null);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: queryReconciliationKey(),
    queryFn: fetchReconciliation,
    staleTime: 60 * 1000,
  });
  const { data: suppliers } = useQuery({ queryKey: ["suppliers-recon"], queryFn: useSuppliersQuery, staleTime: 5 * 60 * 1000 });

  const issues = data?.issues || [];
  const months = useMemo(() => [...new Set(issues.map((i) => i.month))].sort(), [issues]);
  const filtered = issues.filter((i) => (!bank || i.bank === bank) && (!month || i.month === month));
  const counts = TYPE_ORDER.reduce((acc, t) => ({ ...acc, [t]: filtered.filter((i) => i.type === t).length }), {});
  const visible = tab === "all" ? filtered : filtered.filter((i) => i.type === tab);
  const disabled = data && !data.decisions_enabled;

  const openAction = (state) => {
    // Los pickers de vinculo guardan la seleccion en LinkPicker.current.
    const build = state.build;
    setDialog({
      ...state,
      build: (f) => {
        const body = build(f);
        if (body.action === "link") {
          const sel = LinkPicker.current || [];
          if (!sel.length) throw new Error("Elegí al menos uno");
          if (!body.line_keys.length) body.line_keys = sel;
          else body.record_keys = sel;
        }
        return body;
      },
    });
    setDialogKey((k) => k + 1);
  };

  const refresh = (message) => {
    setDialog(null);
    if (message) setFlash({ ok: true, text: message });
    queryClient.invalidateQueries({ queryKey: queryReconciliationKey() });
  };

  const undo = async (id) => {
    if (!window.confirm("¿Deshacer esta decisión? Los registros vuelven a quedar como estaban.")) return;
    try {
      await undoReconciliationDecision(id);
      refresh("Deshecho");
    } catch (e) {
      setFlash({ ok: false, text: e.message });
    }
  };

  const tabs = [
    { key: "all", label: "Todo", count: filtered.length },
    ...TYPE_ORDER.map((t) => ({ key: t, label: TYPE_META[t].plural, count: counts[t] })),
    { key: "pending", label: "Pendientes", count: (data?.pending || []).filter((p) => !bank || p.record.bank === bank).length },
    { key: "history", label: "Historial", count: data?.decisions?.length || 0 },
  ];

  return (
    <>
      <div className="w-full flex items-center gap-2 pb-4 pl-2 pt-4 bg-gray-50 border-b border-b-gray-200 shadow-md mb-2">
        <div className="flex gap-2 items-center justify-between text-xl font-bold text-center pl-2 w-full mr-2">
          <div className="flex gap-2 items-center cursor-pointer" onClick={() => navigate("/home")}>
            <ArrowLeftIcon className="h-5 w-5 cursor-pointer" />
            <div>Conciliación bancaria</div>
          </div>
          <div className="flex items-center gap-2">
            {isFetching && <span className="text-xs font-normal text-slate-400">Actualizando…</span>}
            <Button size="sm" variant="outlined" onClick={() => refetch()}>
              Recalcular
            </Button>
          </div>
        </div>
      </div>

      <div className="px-4 h-full overflow-auto pb-28">
        {error && <div className="p-3 bg-red-50 text-red-700 rounded mb-3 text-sm">{error.message}</div>}
        {flash && (
          <div
            className={utils.cn(
              "p-3 rounded mb-3 text-sm flex justify-between gap-2",
              flash.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"
            )}
          >
            <span>{flash.text}</span>
            <button className="text-xs underline" onClick={() => setFlash(null)}>
              Cerrar
            </button>
          </div>
        )}
        {disabled && (
          <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded mb-3 text-sm">
            Las acciones están deshabilitadas hasta crear la tabla de decisiones: correr{" "}
            <code>database/create_bank_reconciliation_decisions_table.sql</code> en Supabase.
          </div>
        )}

        {data?.statements && (
          <div className="text-xs text-slate-500 mb-3">
            Extractos cargados:{" "}
            {Object.entries(
              data.statements.reduce((acc, s) => {
                (acc[s.bank] = acc[s.bank] || []).push(s);
                return acc;
              }, {})
            )
              .map(
                ([b, sts]) =>
                  `${bankLabel(b)} ${sts.map((s) => `${utils.formatDate(s.period_from)}–${utils.formatDate(s.period_to)}`).join(", ")}`
              )
              .join(" · ")}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
          <select className="border border-slate-200 rounded p-2 text-sm text-slate-600 bg-white" value={bank} onChange={(e) => setBank(e.target.value)}>
            <option value="">Todos los bancos</option>
            <option value="GALICIA">Galicia</option>
            <option value="PROVINCIA">Provincia</option>
          </select>
          <select className="border border-slate-200 rounded p-2 text-sm text-slate-600 bg-white" value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="">Todos los meses</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-1 mb-3 border-b border-slate-200">
          {tabs.map((t) => (
            <button
              key={t.key}
              className={utils.cn(
                "px-3 py-2 text-sm -mb-px border-b-2",
                tab === t.key ? "border-emerald-500 text-emerald-700 font-medium" : "border-transparent text-slate-500"
              )}
              onClick={() => setTab(t.key)}
            >
              {t.label} <span className="text-xs text-slate-400">{t.count}</span>
            </button>
          ))}
        </div>

        {isLoading && <Spinner />}

        {!isLoading && tab === "all" && !month && data?.summary && (
          <MonthSummary summary={data.summary.filter((s) => !bank || s.bank === bank)} onPick={setMonth} />
        )}

        {!isLoading && !["pending", "history"].includes(tab) && (
          <>
            {visible.length === 0 && <div className="text-sm text-slate-500 py-6 text-center">No hay nada pendiente con estos filtros.</div>}
            {visible.map((i) => (
              <IssueCard key={i.id} issue={i} data={data} disabled={disabled} openAction={openAction} />
            ))}
          </>
        )}

        {!isLoading && tab === "pending" && (
          <div>
            {(data?.pending || [])
              .filter((p) => !bank || p.record.bank === bank)
              .map((p) => (
                <div key={p.decision.id} className="bg-white border border-slate-200 rounded-lg p-4 mb-3">
                  <RecordsTable records={[p.record]} />
                  <div className="text-sm text-slate-600 mt-2">
                    {p.decision.note} <span className="text-xs text-slate-400">· {p.decision.username || "—"}</span>
                  </div>
                  <Button size="sm" variant="outlined" className="mt-2" onClick={() => undo(p.decision.id)}>
                    Volver a la lista
                  </Button>
                </div>
              ))}
            {!(data?.pending || []).length && <div className="text-sm text-slate-500 py-6 text-center">No hay registros pendientes.</div>}
          </div>
        )}

        {!isLoading && tab === "history" && (
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-400 border-b border-slate-100">
                  <th className="p-2 font-normal">Fecha</th>
                  <th className="p-2 font-normal">Usuario</th>
                  <th className="p-2 font-normal">Acción</th>
                  <th className="p-2 font-normal">Registros</th>
                  <th className="p-2 font-normal">Nota</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {(data?.decisions || []).map((d) => (
                  <tr key={d.id} className="border-t border-slate-100 align-top">
                    <td className="p-2 whitespace-nowrap">{new Date(d.created_at).toLocaleString("es-AR")}</td>
                    <td className="p-2">{d.username || "—"}</td>
                    <td className="p-2">{ACTION_LABELS[d.action] || d.action}</td>
                    <td className="p-2 text-xs">
                      {(d.record_keys || []).join(", ")}
                      {d.line_keys?.length ? ` · ${d.line_keys.length} línea(s) del banco` : ""}
                    </td>
                    <td className="p-2 text-xs">{d.note}</td>
                    <td className="p-2">
                      <Button size="sm" variant="outlined" onClick={() => undo(d.id)}>
                        Deshacer
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!(data?.decisions || []).length && <div className="text-sm text-slate-500 py-6 text-center">Todavía no hay decisiones.</div>}
          </div>
        )}
      </div>

      {dialog && (
        <ActionDialog key={dialogKey} state={dialog} suppliers={suppliers} onClose={() => setDialog(null)} onDone={refresh} />
      )}
    </>
  );
}

function MonthSummary({ summary, onPick }) {
  if (!summary.length) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto mb-4">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-400 border-b border-slate-100">
            <th className="p-2 font-normal">Mes</th>
            <th className="p-2 font-normal">Banco</th>
            <th className="p-2 font-normal text-right">Movimientos del extracto</th>
            <th className="p-2 font-normal text-right">Conciliadas</th>
            {TYPE_ORDER.map((t) => (
              <th key={t} className="p-2 font-normal text-right">
                {TYPE_META[t].plural}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {summary.map((s) => (
            <tr key={s.bank + s.month} className="border-t border-slate-100 cursor-pointer hover:bg-slate-50" onClick={() => onPick(s.month)}>
              <td className="p-2">{monthLabel(s.month)}</td>
              <td className="p-2">{bankLabel(s.bank)}</td>
              <td className="p-2 text-right">{s.lines}</td>
              <td className="p-2 text-right">{s.ok}</td>
              {TYPE_ORDER.map((t) => (
                <td key={t} className={utils.cn("p-2 text-right", s.by_type[t] ? "font-medium" : "text-slate-300")}>
                  {s.by_type[t] || 0}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
