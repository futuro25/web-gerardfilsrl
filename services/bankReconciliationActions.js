"use strict";

/**
 * Acciones de la pagina de conciliacion bancaria.
 *
 * Cada accion queda guardada como una decision en
 * bank_reconciliation_decisions. Las que tocan datos guardan la copia previa
 * de cada fila modificada (`changes`), asi "Deshacer" deja todo como estaba.
 * Los borrados son logicos, igual que en el resto del sistema.
 */

const supabase = require("../controllers/db");
const PaymentOrderController = require("../controllers/PaymentOrderController");
const AccountMovementController = require("../controllers/AccountMovementController");
const { DECISIONS_TABLE, statementLineByKey } = require("./bankReconciliation");

const OWN_BANKS = new Set(["GALICIA", "PROVINCIA"]);
const CREATE_EXPENSE_CATEGORIES = new Set([
  "GASTOS_BANCARIOS",
  "IMPUESTOS",
  "PAGO_HABERES",
  "SERVICIOS",
  "TRANSFERENCIA_CUENTAS_PROPIAS",
  "OTRO",
]);

class ActionError extends Error {}

function fail(msg) {
  throw new ActionError(msg);
}

function now() {
  return new Date().toISOString();
}

// ---------------------------------------------------------------- change log

/** Registra la copia previa de cada fila que se toca, para poder deshacer. */
class ChangeLog {
  constructor() {
    this.changes = [];
    this.seen = new Set();
  }

  async capture(table, id) {
    const k = `${table}:${id}`;
    if (this.seen.has(k)) return;
    const { data, error } = await supabase.from(table).select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) return;
    this.seen.add(k);
    this.changes.push({ table, id, before: data });
  }

  async update(table, id, patch) {
    await this.capture(table, id);
    const { error } = await supabase.from(table).update(patch).eq("id", id);
    if (error) throw error;
  }

  async softDelete(table, id) {
    await this.update(table, id, { deleted_at: now() });
  }

  async hardDelete(table, row) {
    this.changes.push({ table, id: row.id, before: row, hard_deleted: true });
    const { error } = await supabase.from(table).delete().eq("id", row.id);
    if (error) throw error;
  }

  /** Fila creada. `hard`: la tabla no tiene deleted_at y deshacer la borra. */
  created(table, id, { hard = false } = {}) {
    this.changes.push(hard ? { table, id, before: null, hard_created: true } : { table, id, before: null });
  }
}

async function undoChanges(changes) {
  for (const ch of [...(changes || [])].reverse()) {
    if (ch.before === null && ch.hard_created) {
      const { error } = await supabase.from(ch.table).delete().eq("id", ch.id);
      if (error) throw error;
    } else if (ch.before === null) {
      const { error } = await supabase
        .from(ch.table)
        .update({ deleted_at: now() })
        .eq("id", ch.id);
      if (error) throw error;
    } else if (ch.hard_deleted) {
      const { error } = await supabase.from(ch.table).insert(ch.before);
      if (error) throw error;
    } else {
      const { id, ...rest } = ch.before;
      const { error } = await supabase.from(ch.table).update(rest).eq("id", ch.id);
      if (error) throw error;
    }
  }
}

// ---------------------------------------------------------------- lookups

function parseRecordKey(key) {
  const m = String(key || "").match(/^(OP|MOV):(\d+)$/);
  if (!m) fail(`Registro inválido: ${key}`);
  return { kind: m[1], id: Number(m[2]) };
}

async function getRow(table, id) {
  const { data, error } = await supabase.from(table).select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

async function getActiveRecord(key) {
  const { kind, id } = parseRecordKey(key);
  const row = await getRow(kind === "OP" ? "payment_orders" : "account_movements", id);
  if (!row || row.deleted_at) fail(`${kind === "OP" ? "La OP" : "El movimiento"} ya no está activo`);
  return { kind, id, row };
}

function getLines(keys) {
  const map = statementLineByKey();
  return (keys || []).map((k) => {
    const l = map.get(k);
    if (!l) fail(`Línea del extracto inválida: ${k}`);
    return l;
  });
}

async function selectIds(table, column, value, extra) {
  let q = supabase.from(table).select("*").eq(column, value);
  if (extra) q = extra(q);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

/** Llama a un controlador existente para reutilizar sus reglas. */
function callController(fn, { params = {}, body = {} } = {}) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        resolve({ status: this.statusCode, body: payload });
        return this;
      },
    };
    Promise.resolve(fn({ params, body, query: {}, headers: {} }, res)).catch(reject);
  });
}

// ---------------------------------------------------------------- drop

async function dropCashflowOrder(log, order) {
  await log.softDelete("payment_orders", order.id);
  if (order.paycheck_id) {
    const pc = await getRow("paychecks", order.paycheck_id);
    if (pc && !pc.deleted_at && !pc.movement_id) await log.softDelete("paychecks", pc.id);
  }
  // El egreso de Cashflow se da de baja solo si ninguna otra OP activa lo paga.
  const others = await selectIds("payment_orders", "cashflow_id", order.cashflow_id, (q) =>
    q.is("deleted_at", null).neq("id", order.id)
  );
  if (others.length) return "OP de Cashflow (el egreso lo paga otra OP y queda activo)";

  await log.softDelete("cashflow", order.cashflow_id);
  const pcs = await selectIds("paychecks", "cashflow_id", order.cashflow_id, (q) =>
    q.is("movement_id", null).is("deleted_at", null)
  );
  for (const pc of pcs) await log.softDelete("paychecks", pc.id);
  const taxes = await selectIds("taxes", "invoice_id", order.cashflow_id);
  for (const t of taxes) await log.hardDelete("taxes", t);
  // Algunas OPs de Cashflow tambien tenian un movimiento de Control propio
  // (un cheque cargado a mano). Si ninguna otra OP activa lo usa, se da de baja
  // con la OP: si no, queda suelto repitiendo el pago que se conserva.
  const linkedMovementId = order.account_movement_id || order.source_movement_id;
  if (linkedMovementId) {
    const users = (
      await selectIds("payment_orders", "account_movement_id", linkedMovementId, (q) =>
        q.is("deleted_at", null).neq("id", order.id)
      )
    ).concat(
      await selectIds("payment_orders", "source_movement_id", linkedMovementId, (q) =>
        q.is("deleted_at", null).neq("id", order.id)
      )
    );
    const mov = await getRow("account_movements", linkedMovementId);
    if (!users.length && mov && !mov.deleted_at) {
      await dropMovementCascade(log, linkedMovementId);
      return "OP de Cashflow, su egreso de Cashflow y el movimiento de Control que la acompañaba";
    }
  }
  return "OP de Cashflow y su egreso de Cashflow";
}

async function dropControlOrderOnly(log, order) {
  await log.capture("payment_orders", order.id);
  if (order.account_movement_id) await log.capture("account_movements", order.account_movement_id);
  if (order.paycheck_id) await log.capture("paychecks", order.paycheck_id);
  if (order.account_movement_id) {
    const pcs = await selectIds("paychecks", "movement_id", order.account_movement_id, (q) =>
      q.is("deleted_at", null)
    );
    for (const pc of pcs) await log.capture("paychecks", pc.id);
  }
  if (!order.account_movement_id) {
    await log.softDelete("payment_orders", order.id);
    return "OP";
  }
  const r = await callController(PaymentOrderController.cancelPaymentOrder, {
    params: { id: order.id },
  });
  if (r.body?.error) fail(r.body.error);
  return "OP (la factura queda pendiente de pago)";
}

async function dropMovementCascade(log, movementId) {
  const mov = await getRow("account_movements", movementId);
  if (!mov || mov.deleted_at) fail("El movimiento ya no está activo");
  const invoices = await selectIds("supplier_invoices", "account_movement_id", movementId, (q) =>
    q.is("deleted_at", null)
  );
  const invIds = invoices.map((i) => i.id);
  const orders = [
    ...(await selectIds("payment_orders", "account_movement_id", movementId, (q) =>
      q.is("deleted_at", null)
    )),
  ];
  for (const invId of invIds) {
    for (const o of await selectIds("payment_orders", "supplier_invoice_id", invId, (q) =>
      q.is("deleted_at", null)
    )) {
      if (!orders.some((x) => x.id === o.id)) orders.push(o);
    }
  }
  const retentions = await selectIds("retention_payments", "account_movement_id", movementId, (q) =>
    q.is("deleted_at", null)
  );
  for (const invId of invIds) {
    for (const r of await selectIds("retention_payments", "supplier_invoice_id", invId, (q) =>
      q.is("deleted_at", null)
    )) {
      if (!retentions.some((x) => x.id === r.id)) retentions.push(r);
    }
  }
  const paychecks = await selectIds("paychecks", "movement_id", movementId, (q) =>
    q.is("deleted_at", null)
  );
  const pcIds = new Set(paychecks.map((p) => p.id));
  for (const id of [mov.paycheck_id, ...orders.map((o) => o.paycheck_id)]) {
    if (id && !pcIds.has(id)) {
      const pc = await getRow("paychecks", id);
      if (pc && !pc.deleted_at) {
        paychecks.push(pc);
        pcIds.add(id);
      }
    }
  }
  const veps = await selectIds("veps", "account_movement_id", movementId, (q) =>
    q.is("deleted_at", null)
  );

  for (const o of orders) await log.softDelete("payment_orders", o.id);
  for (const r of retentions) await log.softDelete("retention_payments", r.id);
  for (const i of invoices) await log.softDelete("supplier_invoices", i.id);
  for (const p of paychecks) await log.softDelete("paychecks", p.id);
  for (const v of veps) await log.update("veps", v.id, { paid_at: null, account_movement_id: null });
  await log.softDelete("account_movements", movementId);

  const parts = ["movimiento"];
  if (invoices.length) parts.push(`${invoices.length} factura${invoices.length > 1 ? "s" : ""}`);
  if (orders.length) parts.push(`${orders.length} OP`);
  if (paychecks.length) parts.push(`${paychecks.length} cheque${paychecks.length > 1 ? "s" : ""}`);
  return parts.join(", ");
}

/**
 * mode:
 *   op_and_cashflow  OP de Cashflow + su egreso de Cashflow (default para Cashflow)
 *   op               solo la OP (la factura de Control vuelve a pendiente)
 *   op_and_invoice   la OP, su factura de Control y el movimiento de la factura
 *   movement         movimiento suelto (default para movimientos)
 */
async function dropRecord(log, recordKey, mode) {
  const rec = await getActiveRecord(recordKey);
  if (rec.kind === "MOV") return dropMovementCascade(log, rec.id);
  const order = rec.row;
  if (order.cashflow_id && mode !== "op") return dropCashflowOrder(log, order);
  if (mode === "op_and_invoice") {
    if (!order.account_movement_id) fail("La OP no tiene factura con movimiento asociado");
    return dropMovementCascade(log, order.account_movement_id);
  }
  if (order.cashflow_id) {
    await log.softDelete("payment_orders", order.id);
    return "OP (el egreso de Cashflow queda activo)";
  }
  return dropControlOrderOnly(log, order);
}

// ---------------------------------------------------------------- fix

/**
 * Ajusta un registro para que quede igual al extracto.
 * fields: { amount, date, bank, supplier_id } (cualquiera de ellos).
 */
async function fixRecord(log, recordKey, fields) {
  const rec = await getActiveRecord(recordKey);
  const f = fields || {};
  const amount = f.amount != null && f.amount !== "" ? Math.abs(Number(f.amount)) : null;
  if (amount != null && !(amount > 0)) fail("Importe inválido");
  const date = f.date ? String(f.date).slice(0, 10) : null;
  const bank = f.bank ? String(f.bank).toUpperCase() : null;
  if (bank && !OWN_BANKS.has(bank)) fail("Banco inválido");
  const supplierId = f.supplier_id ? Number(f.supplier_id) : null;
  if (supplierId) {
    const s = await getRow("suppliers", supplierId);
    if (!s) fail("Proveedor inexistente");
  }
  if (amount == null && !date && !bank && !supplierId) fail("No hay nada para ajustar");

  const changed = [];
  if (rec.kind === "MOV") {
    const m = rec.row;
    const patch = {};
    const isChequeOut = m.is_cheque && m.type === "EGRESO";
    if (amount != null) patch.amount = amount;
    if (date) {
      if (isChequeOut && m.cheque_due_date) patch.cheque_due_date = date;
      else patch.date = date;
    }
    if (bank) {
      patch.bank = bank;
      if (isChequeOut) patch.cheque_bank = bank;
    }
    if (supplierId) patch.supplier_id = supplierId;
    await log.update("account_movements", m.id, patch);
    changed.push("movimiento");
    const pcId = m.paycheck_id;
    if (pcId && (amount != null || date)) {
      const pcPatch = {};
      if (amount != null) pcPatch.amount = amount;
      if (date && isChequeOut) pcPatch.due_date = date;
      if (Object.keys(pcPatch).length) {
        await log.update("paychecks", pcId, pcPatch);
        changed.push("cheque");
      }
    }
    return changed.join(", ");
  }

  const o = rec.row;
  const isCheque = o.payment_method === "CHEQUE";
  const patch = {};
  if (amount != null) patch.amount = amount;
  if (date) {
    patch.payment_date = date;
    if (isCheque) patch.cheque_due_date = date;
  }
  if (bank) {
    patch.bank = bank;
    if (isCheque) patch.cheque_bank = bank;
  }
  if (supplierId) patch.supplier_id = supplierId;
  await log.update("payment_orders", o.id, patch);
  changed.push(o.order_number || "OP");

  if (o.account_movement_id) {
    const siblings = await selectIds("payment_orders", "account_movement_id", o.account_movement_id, (q) =>
      q.is("deleted_at", null)
    );
    const mov = await getRow("account_movements", o.account_movement_id);
    if (mov && !mov.deleted_at) {
      const mp = {};
      if (siblings.length <= 1) {
        if (amount != null) mp.amount = amount;
        if (bank) {
          mp.bank = bank;
          if (isCheque) mp.cheque_bank = bank;
        }
        if (date && isCheque && mov.cheque_due_date) mp.cheque_due_date = date;
      }
      if (supplierId) mp.supplier_id = supplierId;
      if (Object.keys(mp).length) {
        await log.update("account_movements", mov.id, mp);
        changed.push("movimiento de la factura");
      }
    }
  }
  if (supplierId && o.supplier_invoice_id) {
    await log.update("supplier_invoices", o.supplier_invoice_id, { supplier_id: supplierId });
    changed.push("factura");
  }
  if (supplierId && o.cashflow_id) {
    await log.update("cashflow", o.cashflow_id, { provider: String(supplierId) });
    changed.push("egreso de Cashflow");
  }
  if (isCheque && (amount != null || date || bank)) {
    const pcId = o.paycheck_id;
    if (pcId) {
      const pcPatch = {};
      if (amount != null) pcPatch.amount = amount;
      if (date) pcPatch.due_date = date;
      if (bank) pcPatch.bank = bank;
      await log.update("paychecks", pcId, pcPatch);
      changed.push("cheque");
    }
  }
  return changed.join(", ");
}

// ---------------------------------------------------------------- create

async function createFromLine(log, line, input) {
  const type = line.amt < 0 ? "EGRESO" : "INGRESO";
  const amount = Math.abs(line.amt);
  const description = String(input.description || "").trim() || `${line.desc} ${line.who || ""}`.trim();
  const body = {
    type,
    date: input.date || line.date,
    amount,
    description,
    movement_kind: "UNICA VEZ",
    bank: line.bank,
  };
  if (type === "EGRESO") {
    const cat = input.expense_category;
    if (!CREATE_EXPENSE_CATEGORIES.has(cat)) {
      fail("Elegí el concepto del egreso. Las facturas de proveedor se cargan en Control y después se vinculan.");
    }
    body.expense_category = cat;
    body.payment_method = input.payment_method || "TRANSFERENCIA";
    if (cat === "TRANSFERENCIA_CUENTAS_PROPIAS") {
      body.bank_to = [...OWN_BANKS].find((b) => b !== line.bank);
    }
    if (input.supplier_id) body.supplier_id = input.supplier_id;
    if (input.invoice_number) body.invoice_number = input.invoice_number;
  } else {
    body.payment_method = "TRANSFERENCIA";
  }
  const r = await callController(AccountMovementController.createMovement, { body });
  if (r.body?.error) fail(r.body.error);
  const created = Array.isArray(r.body) ? r.body[0] : r.body;
  if (!created?.id) fail("No se pudo crear el movimiento");
  log.created("account_movements", created.id);
  return created;
}

async function createFeeMovement(log, { bank, month, amount, date }) {
  if (!OWN_BANKS.has(bank)) fail("Banco inválido");
  const value = Number(amount);
  if (!value) fail("Importe inválido");
  const body = {
    type: value < 0 ? "EGRESO" : "INGRESO",
    date,
    amount: Math.round(Math.abs(value) * 100) / 100,
    description: `Gastos bancarios ${bank} ${month} (impuestos, comisiones y percepciones según extracto)`,
    movement_kind: "UNICA VEZ",
    bank,
    payment_method: "DEBITO AUTOMATICO",
  };
  if (body.type === "EGRESO") body.expense_category = "GASTOS_BANCARIOS";
  const r = await callController(AccountMovementController.createMovement, { body });
  if (r.body?.error) fail(r.body.error);
  const created = Array.isArray(r.body) ? r.body[0] : r.body;
  if (!created?.id) fail("No se pudo crear el movimiento");
  log.created("account_movements", created.id);
  return created;
}

// ---------------------------------------------------------------- dispatcher

async function saveDecision({ action, bank, line_keys, record_keys, note, changes, user }) {
  const { data, error } = await supabase
    .from(DECISIONS_TABLE)
    .insert({
      action,
      bank: bank || null,
      line_keys: line_keys || [],
      record_keys: record_keys || [],
      note: note || null,
      changes: changes && changes.length ? changes : null,
      user_id: user?.id || null,
      username: user?.username || null,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function ensureDecisionsTable() {
  const { error } = await supabase.from(DECISIONS_TABLE).select("id").limit(1);
  if (error) {
    fail(
      "Falta crear la tabla bank_reconciliation_decisions: correr database/create_bank_reconciliation_decisions_table.sql en Supabase."
    );
  }
}

async function runAction(input, user) {
  await ensureDecisionsTable();
  const action = input.action;
  const note = input.note ? String(input.note).slice(0, 1000) : null;
  const lineKeys = input.line_keys || [];
  const recordKeys = input.record_keys || [];
  const lines = getLines(lineKeys);
  const bank = input.bank || lines[0]?.bank || null;
  const log = new ChangeLog();

  try {
    switch (action) {
      case "link":
      case "accept_diff": {
        if (!lines.length || !recordKeys.length) fail("Elegí la línea del banco y el registro");
        for (const k of recordKeys) await getActiveRecord(k);
        const d = await saveDecision({ action, bank, line_keys: lineKeys, record_keys: recordKeys, note, user });
        return { decision: d, message: action === "link" ? "Vinculado" : "Diferencia aceptada" };
      }
      case "keep_both": {
        if (recordKeys.length < 2) fail("Faltan los registros");
        const d = await saveDecision({ action, bank, record_keys: recordKeys, note, user });
        return { decision: d, message: "Se conservan todos los registros" };
      }
      case "ignore_line": {
        if (!lines.length) fail("Falta la línea del banco");
        if (!note) fail("Indicá el motivo");
        const d = await saveDecision({ action, bank, line_keys: lineKeys, note, user });
        return { decision: d, message: "Línea ignorada" };
      }
      case "pending": {
        if (!recordKeys.length) fail("Falta el registro");
        for (const k of recordKeys) await getActiveRecord(k);
        const d = await saveDecision({ action, bank, record_keys: recordKeys, note, user });
        return { decision: d, message: "Quedó como pendiente" };
      }
      case "drop": {
        if (!recordKeys.length) fail("Falta el registro a dar de baja");
        const done = [];
        for (const k of recordKeys) done.push(await dropRecord(log, k, input.modes?.[k] || input.mode));
        const d = await saveDecision({
          action,
          bank,
          line_keys: lineKeys,
          record_keys: recordKeys,
          note,
          changes: log.changes,
          user,
        });
        return { decision: d, message: `Dado de baja: ${done.join("; ")}` };
      }
      case "fix": {
        if (recordKeys.length !== 1) fail("Elegí un solo registro para ajustar");
        const done = await fixRecord(log, recordKeys[0], input.fields);
        const d = await saveDecision({
          action,
          bank,
          line_keys: lineKeys,
          record_keys: recordKeys,
          note,
          changes: log.changes,
          user,
        });
        return { decision: d, message: `Ajustado: ${done}` };
      }
      case "create": {
        if (lines.length !== 1) fail("Elegí una línea del banco");
        const created = await createFromLine(log, lines[0], input.movement || {});
        const d = await saveDecision({
          action,
          bank,
          line_keys: lineKeys,
          record_keys: [`MOV:${created.id}`],
          note,
          changes: log.changes,
          user,
        });
        return { decision: d, message: `Movimiento #${created.id} creado y vinculado` };
      }
      case "create_fee": {
        const f = input.fee || {};
        const created = await createFeeMovement(log, f);
        const d = await saveDecision({
          action: "create",
          bank: f.bank,
          record_keys: [`MOV:${created.id}`],
          note: note || `Gastos bancarios ${f.month}`,
          changes: log.changes,
          user,
        });
        return { decision: d, message: `Gastos bancarios cargados (Mov. #${created.id})` };
      }
      default:
        fail("Acción desconocida");
    }
  } catch (e) {
    // Si algo fallo a mitad de camino, se vuelve atras lo que se alcanzo a tocar.
    if (log.changes.length) {
      try {
        await undoChanges(log.changes);
      } catch (undoErr) {
        console.error("reconciliation rollback", undoErr.message);
        e.message += ` (no se pudo volver atrás todo: ${undoErr.message})`;
      }
    }
    throw e;
  }
}

async function undoDecision(id) {
  await ensureDecisionsTable();
  const { data: d, error } = await supabase.from(DECISIONS_TABLE).select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!d) fail("Decisión inexistente");
  if (d.undone_at) fail("La decisión ya estaba deshecha");
  await undoChanges(d.changes);
  const { error: upErr } = await supabase
    .from(DECISIONS_TABLE)
    .update({ undone_at: now() })
    .eq("id", id);
  if (upErr) throw upErr;
  return { message: "Deshecho" };
}

module.exports = { runAction, undoDecision, ActionError, ChangeLog, undoChanges, saveDecision };
