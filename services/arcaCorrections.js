"use strict";

/**
 * Aplica las correcciones que surgen de cruzar el sistema contra los
 * comprobantes de ARCA (scripts/arca-corrections/plan.json).
 *
 * Cada correccion es una unidad: si falla se revierte sola. Todas quedan como
 * decision "arca" (los duplicados, "drop") en bank_reconciliation_decisions,
 * con la copia previa de cada fila, y se pueden deshacer.
 */

const supabase = require("../controllers/db");
const { ChangeLog, undoChanges, undoDecision, saveDecision, runAction } = require("./bankReconciliationActions");
const { buildMovementPaymentFields } = require("./supplierInvoiceLifecycle");

const TABLE = "bank_reconciliation_decisions";
const NOTE = "ARCA";
const round2 = (x) => Math.round(Number(x) * 100) / 100;
const digits = (x) => String(x || "").replace(/\D/g, "");

async function rows(table, column, value, activeOnly = true) {
  let q = supabase.from(table).select("*").eq(column, value);
  if (activeOnly) q = q.is("deleted_at", null);
  const { data, error } = await q;
  if (error) throw new Error(`${table}: ${error.message}`);
  return data || [];
}

async function active(table, id) {
  const [row] = await rows(table, "id", id);
  if (!row) throw new Error(`${table} #${id} no está activo`);
  return row;
}

async function insert(log, table, row, opts) {
  const { data, error } = await supabase.from(table).insert(row).select().single();
  if (error) throw new Error(`${table}: ${error.message}`);
  log.created(table, data.id, opts);
  return data;
}

/** Deja una sola linea de IVA con el importe de ARCA (o ninguna si es 0). */
async function setIva(log, table, column, id, iva) {
  const current = (await rows(table, column, id, false)).filter((t) => /^IVA$/i.test(t.name || ""));
  if (current.length === 1 && iva && round2(current[0].amount) === iva) return;
  if (!iva) {
    for (const t of current) await log.hardDelete(table, t);
    return;
  }
  const [first, ...extra] = current;
  if (first) await log.update(table, first.id, { amount: iva });
  else await insert(log, table, { [column]: id, name: "IVA", amount: iva }, { hard: true });
  for (const t of extra) await log.hardDelete(table, t);
}

async function clientIdByCuit(cuit) {
  const { data, error } = await supabase.from("clients").select("*").is("deleted_at", null);
  if (error) throw error;
  const c = (data || []).find((x) => digits(x.document_number) === cuit);
  if (!c) throw new Error(`Cliente ${cuit} no encontrado`);
  return c.id;
}

const units = {
  async clientes(log, x) {
    const c = await insert(log, "clients", {
      name: x.nombre,
      last_name: x.nombre,
      fantasy_name: x.nombre,
      document_type: "CUIT",
      document_number: x.cuit,
    });
    return `Cliente nuevo ${x.nombre} (#${c.id})`;
  },

  async ventas_nuevas(log, x) {
    const d = await insert(log, "deliveries", {
      client_id: await clientIdByCuit(x.cuit),
      invoice_number: x.numero,
      document_type: x.nc ? "NC" : "FACTURA",
      amount: x.neto,
      total: x.total,
      due_date: x.fecha,
      description: "Cargada desde ARCA",
    });
    await setIva(log, "taxes_deliveries", "invoice_id", d.id, x.iva);
    return `Venta nueva ${x.numero} de ${x.nombre} (#${d.id})`;
  },

  async ventas_corregir(log, x) {
    const d = await active("deliveries", x.id);
    const other = (await rows("taxes_deliveries", "invoice_id", x.id, false)).filter((t) => !/^IVA$/i.test(t.name || ""));
    let description = d.description || "";
    // La venta estaba cargada por lo cobrado: el dato se conserva en el detalle.
    if (Math.abs(d.total - x.total) > 1) description += ` [Importe cargado antes: ${round2(d.total)}]`;
    for (const t of other) {
      if (Math.abs(t.amount) > 1) description += ` [${t.name}: ${t.amount}]`;
      await log.hardDelete("taxes_deliveries", t);
    }
    await log.update("deliveries", x.id, {
      invoice_number: x.numero,
      due_date: x.fecha,
      amount: x.neto,
      total: x.total,
      description,
    });
    await setIva(log, "taxes_deliveries", "invoice_id", x.id, x.iva);
    return `Venta #${x.id}: ${d.invoice_number} → ${x.numero}`;
  },

  async ventas_baja(log, x) {
    await active("deliveries", x.id);
    await log.softDelete("deliveries", x.id);
    return `Venta #${x.id} dada de baja: ${x.motivo}`;
  },

  async partidas(log, x) {
    const keep = await active("supplier_invoices", x.queda);
    const orders = await rows("payment_orders", "supplier_invoice_id", keep.id);
    for (const id of x.unir) {
      const part = await active("supplier_invoices", id);
      if (part.supplier_id !== keep.supplier_id) throw new Error(`La factura #${id} es de otro proveedor`);
      for (const o of await rows("payment_orders", "supplier_invoice_id", id)) {
        await log.update("payment_orders", o.id, {
          supplier_invoice_id: keep.id,
          account_movement_id: keep.account_movement_id,
        });
        orders.push(o);
      }
      for (const p of await rows("paychecks", "movement_id", part.account_movement_id)) {
        await log.update("paychecks", p.id, { movement_id: keep.account_movement_id });
      }
      if ((await rows("retention_payments", "supplier_invoice_id", id)).length) {
        throw new Error(`La factura #${id} tiene retenciones: revisar a mano`);
      }
      await log.softDelete("supplier_invoices", id);
      await log.softDelete("account_movements", part.account_movement_id);
    }
    const paid = round2(orders.reduce((a, o) => a + Math.abs(o.amount), 0));
    const latest = orders.sort((a, b) => String(a.payment_date).localeCompare(String(b.payment_date)))[orders.length - 1];
    await log.update("account_movements", keep.account_movement_id, {
      ...buildMovementPaymentFields({ ...latest, amount: paid }),
      date: x.fecha,
    });
    await log.update("supplier_invoices", keep.id, {
      invoice_number: x.numero,
      document_date: x.fecha,
      amount: x.neto,
      // Centavos de redondeo: manda lo pagado, si no la factura queda pendiente.
      total: Math.abs(paid - x.total) <= 1 ? paid : x.total,
    });
    await setIva(log, "taxes", "supplier_invoice_id", keep.id, x.iva);
    return `Factura ${x.numero}: ${orders.length} pagos unidos en la #${keep.id}`;
  },

  async compras_corregir(log, x) {
    const inv = await active("supplier_invoices", x.id);
    const patch = {};
    if (inv.invoice_number !== x.numero) patch.invoice_number = x.numero;
    if (String(inv.document_date).slice(0, 10) !== x.fecha) patch.document_date = x.fecha;
    if (!x.solo_numero) {
      if (Math.abs(inv.amount - x.neto) > 0.009) patch.amount = x.neto;
      if (x.usar_total && Math.abs(inv.total - x.total) > 1) patch.total = x.total;
    }
    const before = log.changes.length;
    if (Object.keys(patch).length) await log.update("supplier_invoices", x.id, patch);
    if (patch.document_date && inv.account_movement_id) {
      await log.update("account_movements", inv.account_movement_id, { date: x.fecha });
    }
    if (!x.solo_numero) await setIva(log, "taxes", "supplier_invoice_id", x.id, x.iva);
    if (log.changes.length === before) return null;
    return `Factura #${x.id}: ${inv.invoice_number || "sin número"} → ${x.numero}`;
  },

  async nc_corregir(log, x) {
    const op = await active("payment_orders", x.id);
    const inv = x.factura ? await active("supplier_invoices", x.factura) : null;
    await log.update("payment_orders", x.id, {
      ...(inv ? { supplier_invoice_id: inv.id, account_movement_id: inv.account_movement_id } : {}),
      credit_note_number: x.numero,
      payment_date: x.fecha,
      amount: x.total,
      credit_note_net: x.neto,
      credit_note_iva: x.iva,
    });
    return `Nota de crédito ${op.order_number} → ${x.numero}`;
  },

  async nc_nuevas(log, x, ctx) {
    const inv = await active("supplier_invoices", x.factura);
    ctx.order += 1;
    const op = await insert(log, "payment_orders", {
      order_number: `OP-${String(ctx.order).padStart(4, "0")}`,
      supplier_id: inv.supplier_id,
      supplier_invoice_id: inv.id,
      account_movement_id: inv.account_movement_id,
      payment_method: "NOTA DE CREDITO",
      amount: x.total,
      payment_date: x.fecha,
      description: "Cargada desde ARCA",
      credit_note_number: x.numero,
      credit_note_net: x.neto,
      credit_note_iva: x.iva,
      bank: null,
    });
    return `Nota de crédito ${x.numero} aplicada a la factura #${inv.id} (${op.order_number})`;
  },

  async compras_baja(log, x) {
    const inv = await active("supplier_invoices", x.id);
    await log.softDelete("payment_orders", x.op);
    await log.softDelete("supplier_invoices", x.id);
    await log.softDelete("account_movements", inv.account_movement_id);
    return `Factura #${x.id} dada de baja: ${x.motivo}`;
  },
};

/** Proveedor por CUIT; si no existe se crea en la misma decision que la compra. */
async function supplierIdByCuit(log, x) {
  const { data, error } = await supabase.from("suppliers").select("*").is("deleted_at", null).order("id", { ascending: true });
  if (error) throw error;
  const s = (data || []).find((r) => digits(r.cuit) === x.cuit);
  if (s) return s.id;
  const created = await insert(log, "suppliers", {
    name: x.nombre,
    last_name: x.nombre,
    fantasy_name: x.nombre,
    cuit: x.cuit,
    tax_regime: x.numero.startsWith("C") ? "MONOTRIBUTISTA" : "RESPONSABLE INSCRIPTO",
  });
  return created.id;
}

/** La factura toma como pago un movimiento que ya estaba cargado suelto. */
async function attachMovement(log, invoice, movementId, date, ctx) {
  const mov = await active("account_movements", movementId);
  if ((await rows("payment_orders", "account_movement_id", movementId)).length) {
    throw new Error(`El movimiento #${movementId} ya tiene una OP`);
  }
  const paid = round2(mov.amount);
  await log.update("account_movements", movementId, { expense_category: "FACTURA", date, supplier_id: null });
  await log.update("supplier_invoices", invoice.id, {
    account_movement_id: movementId,
    image_key: invoice.image_key || mov.image_key || null,
    // Un centavo de redondeo no puede dejar la factura pendiente.
    ...(Math.abs(paid - invoice.total) <= 1 ? { total: paid } : {}),
  });
  ctx.order += 1;
  return insert(log, "payment_orders", {
    order_number: `OP-${String(ctx.order).padStart(4, "0")}`,
    supplier_id: invoice.supplier_id,
    supplier_invoice_id: invoice.id,
    account_movement_id: movementId,
    payment_method: mov.payment_method === "TRANSFERENCIA" ? "TRANSFERENCIA" : "DEBITO AUTOMATICO",
    amount: paid,
    payment_date: String(mov.date).slice(0, 10),
    description: mov.description,
    bank: mov.bank,
  });
}

function creditNoteOrder(ctx, invoice, nc) {
  ctx.order += 1;
  return {
    order_number: `OP-${String(ctx.order).padStart(4, "0")}`,
    supplier_id: invoice.supplier_id,
    supplier_invoice_id: invoice.id,
    account_movement_id: invoice.account_movement_id,
    payment_method: "NOTA DE CREDITO",
    amount: nc.total,
    payment_date: nc.fecha,
    description: "Cargada desde ARCA",
    credit_note_number: nc.numero,
    credit_note_net: nc.neto,
    credit_note_iva: nc.iva,
    bank: null,
  };
}

Object.assign(units, {
  async proveedores_cuit(log, x) {
    const s = await active("suppliers", x.id);
    if (digits(s.cuit)) throw new Error(`El proveedor #${x.id} ya tiene CUIT`);
    await log.update("suppliers", x.id, { cuit: x.cuit });
    return `CUIT de ${s.fantasy_name}: ${x.cuit}`;
  },

  async correcciones(log, x) {
    const row = await active(x.tabla, x.id);
    for (const [k, v] of Object.entries(x.antes)) {
      if (String(row[k]) !== String(v)) throw new Error(`${x.tabla} #${x.id}: ${k} cambió (${row[k]})`);
    }
    await log.update(x.tabla, x.id, x.cambios);
    return x.motivo;
  },

  async enganchar(log, x, ctx) {
    const inv = await active("supplier_invoices", x.factura);
    if (inv.account_movement_id) throw new Error(`La factura #${inv.id} ya tiene movimiento`);
    const mov = await active("account_movements", x.movimiento);
    await log.update("supplier_invoices", inv.id, { total: round2(mov.amount) });
    const op = await attachMovement(log, { ...inv, total: round2(mov.amount) }, x.movimiento, String(inv.document_date).slice(0, 10), ctx);
    return `Factura ${inv.invoice_number}: pagada con el movimiento #${x.movimiento} (${op.order_number})`;
  },

  /** Factura, nota de credito y factura nueva: un solo cheque real. */
  async cladd(log, x, ctx) {
    const wrong = await active("supplier_invoices", x.factura_error);
    const paid = await active("supplier_invoices", x.factura_pagada);
    const cancelled = await active("supplier_invoices", x.factura_anulada);
    await log.softDelete("payment_orders", x.op_sobra_pagada);
    await log.softDelete("payment_orders", x.op_sobra_anulada);
    await log.softDelete("account_movements", paid.account_movement_id);
    await log.update("payment_orders", x.op_cheque, { supplier_invoice_id: paid.id });
    await log.update("supplier_invoices", paid.id, { account_movement_id: x.movimiento_cheque });
    await log.update("account_movements", x.movimiento_cheque, {
      date: String(paid.document_date).slice(0, 10),
      description: paid.description,
    });
    await log.softDelete("supplier_invoices", wrong.id);
    await insert(log, "payment_orders", creditNoteOrder(ctx, cancelled, x.nc));
    await log.update("account_movements", cancelled.account_movement_id, { payment_method: "NOTA DE CREDITO", bank: null });
    return `Cladd: la nota de crédito ${x.nc.numero} anula la ${cancelled.invoice_number} y el eCheq 48 paga la ${paid.invoice_number}`;
  },

  async compras(log, x, ctx) {
    const supplierId = await supplierIdByCuit(log, x);
    const same = (await rows("supplier_invoices", "supplier_id", supplierId)).find((i) => i.invoice_number === x.numero);
    if (same) throw new Error(`Ya está cargada (#${same.id})`);
    let invoice = await insert(log, "supplier_invoices", {
      supplier_id: supplierId,
      invoice_number: x.numero,
      document_date: x.fecha,
      amount: x.neto,
      total: x.total,
      description: "Cargada desde ARCA",
    });
    await setIva(log, "taxes", "supplier_invoice_id", invoice.id, x.iva);
    if (x.movimiento) {
      const op = await attachMovement(log, invoice, x.movimiento, x.fecha, ctx);
      return `Compra ${x.numero} de ${x.nombre}: pagada con el movimiento #${x.movimiento} (${op.order_number})`;
    }
    const pay = x.nc ? { metodo: "NOTA DE CREDITO" } : x.pago;
    const mov = await insert(log, "account_movements", {
      type: "EGRESO",
      responsible: "Sin especificar",
      movement_kind: "UNICA VEZ",
      date: x.fecha,
      amount: x.total,
      description: `${x.nombre} (desde ARCA)`,
      expense_category: "FACTURA",
      payment_method: pay?.metodo || null,
      bank: pay?.banco || null,
      is_cheque: false,
    });
    await log.update("supplier_invoices", invoice.id, { account_movement_id: mov.id });
    invoice = { ...invoice, account_movement_id: mov.id };
    const keys = [];
    if (x.nc) await insert(log, "payment_orders", creditNoteOrder(ctx, invoice, x.nc));
    else if (pay) {
      ctx.order += 1;
      const op = await insert(log, "payment_orders", {
        order_number: `OP-${String(ctx.order).padStart(4, "0")}`,
        supplier_id: supplierId,
        supplier_invoice_id: invoice.id,
        account_movement_id: mov.id,
        payment_method: pay.metodo,
        amount: x.total,
        payment_date: pay.fecha,
        description: pay.detalle || "Cargada desde ARCA",
        bank: pay.banco || null,
      });
      // La plata ya esta contada en otro registro: no toca saldos ni se concilia.
      if (x.solo_libro) keys.push(`MOV:${mov.id}`, `OP:${op.id}`);
    }
    return { note: `Compra ${x.numero} de ${x.nombre}${x.nc ? `, anulada por ${x.nc.numero}` : ""}`, keys };
  },
});

// Los duplicados y las bajas van antes de corregir numeros, y las notas de
// credito despues de corregir la factura a la que se aplican.
const STEPS = ["clientes", "ventas_baja", "ventas_corregir", "ventas_nuevas", "partidas", "compras_baja", "compras_corregir", "nc_corregir", "nc_nuevas", "proveedores_cuit", "correcciones", "enganchar", "cladd", "compras"];

async function applyCorrections(plan, { user, onProgress } = {}) {
  const prefix = plan.nota || NOTE;
  const result = { ok: {}, sin_cambios: 0, errores: [] };
  const { data: nums, error } = await supabase.from("payment_orders").select("order_number");
  if (error) throw error;
  const ctx = { order: (nums || []).reduce((a, o) => Math.max(a, Number(digits(o.order_number)) || 0), 0) };

  for (const x of plan.duplicados || []) {
    try {
      const op = await active("payment_orders", x.op);
      if (op.supplier_invoice_id !== x.factura) throw new Error(`La OP ya no paga la factura #${x.factura}`);
      await active("supplier_invoices", x.queda);
      await runAction(
        {
          action: "drop",
          record_keys: [`OP:${x.op}`],
          mode: "op_and_invoice",
          note: `${prefix} · duplicado: factura ${x.numero} cargada dos veces, queda la #${x.queda}.`,
        },
        user
      );
      result.ok.duplicados = (result.ok.duplicados || 0) + 1;
    } catch (e) {
      result.errores.push({ paso: "duplicados", x, error: e.message });
    }
  }

  for (const step of STEPS) {
    for (const x of [].concat(plan[step] || [])) {
      const log = new ChangeLog();
      try {
        const done = await units[step](log, x, ctx);
        const note = done?.note || done;
        if (!note) {
          result.sin_cambios += 1;
          continue;
        }
        await saveDecision({ action: "arca", record_keys: done.keys, note: `${prefix} · ${note}`, changes: log.changes, user });
        result.ok[step] = (result.ok[step] || 0) + 1;
      } catch (e) {
        await undoChanges(log.changes);
        result.errores.push({ paso: step, x, error: e.message });
      }
    }
    if (onProgress) onProgress(step);
  }
  return result;
}

/** Deshace las correcciones de un plan, de la ultima a la primera. */
async function undoCorrections(prefix = NOTE) {
  const { data, error } = await supabase
    .from(TABLE)
    .select("id")
    .like("note", `${prefix} · %`)
    .is("undone_at", null)
    .order("id", { ascending: false });
  if (error) throw error;
  for (const d of data || []) await undoDecision(d.id);
  return { undone: (data || []).length };
}

module.exports = { applyCorrections, undoCorrections };
