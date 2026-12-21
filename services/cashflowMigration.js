"use strict";

/**
 * Pasa los egresos de Cashflow (modulo viejo) a Control.
 *
 * Por cada factura de Cashflow (egreso con numero de comprobante):
 *   - crea la factura de Control (neto, total, numero, fecha del comprobante),
 *   - crea el movimiento de egreso "FACTURA", igual a los que arma Control,
 *   - la OP que ya la pagaba pasa a apuntar a esa factura y ese movimiento,
 *   - el IVA (tabla taxes) pasa a la factura de Control,
 *   - los cheques ligados al egreso pasan al movimiento,
 *   - el egreso de Cashflow se da de baja (baja logica).
 *
 * Las facturas de "compensacion" de Cashflow (factura sin OP + pago directo
 * sin numero por el mismo importe) pasan como factura + una OP nueva.
 *
 * Los ingresos de Cashflow:
 *   - categoria VENTAS → Facturas Ventas (deliveries) con su IVA en
 *     taxes_deliveries; el Libro IVA Ventas los sigue leyendo desde ahi;
 *   - categoria NOTA DE CREDITO → son notas recibidas de proveedores (el
 *     proveedor estaba dado de alta como cliente): pasan a Control como OP con
 *     forma de pago NOTA DE CREDITO (neto e IVA discriminados), que es como
 *     Control las informa en el Libro IVA Compras y en la cuenta corriente.
 *
 * Los movimientos creados quedan marcados (responsible = MIGRATED_RESPONSIBLE)
 * y no cuentan en el saldo de los bancos de Control: son pagos anteriores al
 * saldo inicial cargado en Control, o pagos que ya estaban fuera de Control.
 *
 * Cada egreso migrado queda como una decision "migrate" en
 * bank_reconciliation_decisions con la copia previa de cada fila tocada:
 * se puede deshacer uno por uno desde Historial o todos con undoMigration().
 */

const supabase = require("../controllers/db");
const { ChangeLog, undoChanges, saveDecision } = require("./bankReconciliationActions");
const { MIGRATED_RESPONSIBLE } = require("./accountMovementBalance");

const DECISIONS_TABLE = "bank_reconciliation_decisions";

const PAYMENT_METHOD_MAP = {
  "TRANSFERENCIA BANCARIA": "TRANSFERENCIA",
  TRANSFERENCIA: "TRANSFERENCIA",
  EFECTIVO: "EFECTIVO",
  CHEQUE: "CHEQUE",
  "TARJETA CREDITO": "TARJETA DE CREDITO",
};

function day(d) {
  return String(d || "").slice(0, 10);
}

function abs(x) {
  return Math.abs(Number(x) || 0);
}

function round2(x) {
  return Math.round(Number(x) * 100) / 100;
}

async function fetchAll(table) {
  let out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out = out.concat(data || []);
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function insertRow(log, table, row) {
  const { data, error } = await supabase.from(table).insert(row).select().single();
  if (error) throw new Error(`${table}: ${error.message}`);
  log.created(table, data.id);
  return data;
}

function hasReference(cf) {
  return Boolean(String(cf.reference || "").trim());
}

/** Arma el plan: que se migra, como, y que queda afuera. */
async function planMigration() {
  const [cashflow, orders, taxes, paychecks] = await Promise.all([
    fetchAll("cashflow"),
    fetchAll("payment_orders"),
    fetchAll("taxes"),
    fetchAll("paychecks"),
  ]);
  const egresos = cashflow.filter((c) => !c.deleted_at && c.type === "EGRESO");
  const activeOrders = orders.filter((o) => !o.deleted_at);
  const orderByCashflow = new Map();
  for (const o of activeOrders) {
    if (!o.cashflow_id) continue;
    if (!orderByCashflow.has(o.cashflow_id)) orderByCashflow.set(o.cashflow_id, []);
    orderByCashflow.get(o.cashflow_id).push(o);
  }

  const plan = { invoices: [], compensations: [], skipped: [] };
  const payments = egresos.filter((c) => !hasReference(c) && !orderByCashflow.has(c.id));
  const usedPayments = new Set();

  for (const cf of egresos) {
    if (!hasReference(cf)) continue;
    const ops = orderByCashflow.get(cf.id) || [];
    const cfTaxes = taxes.filter((t) => t.invoice_id === cf.id && t.supplier_invoice_id == null);
    const cfCheques = paychecks.filter((p) => !p.deleted_at && p.cashflow_id === cf.id && p.movement_id == null);
    if (ops.length) {
      plan.invoices.push({ cf, ops, taxes: cfTaxes, cheques: cfCheques });
      continue;
    }
    // Factura de compensacion: busca el pago directo del mismo proveedor e importe.
    const pay = payments
      .filter(
        (p) =>
          !usedPayments.has(p.id) &&
          String(p.provider) === String(cf.provider) &&
          Math.abs(abs(p.amount) - abs(cf.amount)) < 0.01
      )
      .sort(
        (a, b) =>
          Math.abs(new Date(day(a.date)) - new Date(day(cf.date))) -
          Math.abs(new Date(day(b.date)) - new Date(day(cf.date)))
      )[0];
    if (pay) {
      usedPayments.add(pay.id);
      plan.compensations.push({ cf, payment: pay, taxes: cfTaxes, cheques: cfCheques });
    } else {
      plan.skipped.push({ cf, reason: "Factura sin OP ni pago directo que la compense" });
    }
  }
  for (const p of payments) {
    if (!usedPayments.has(p.id)) {
      plan.skipped.push({ cf: p, reason: "Pago directo sin factura que lo respalde" });
    }
  }
  plan.ingresos = cashflow.filter((c) => !c.deleted_at && c.type === "INGRESO").length;
  plan.maxOrderNumber = activeOrders
    .concat(orders)
    .reduce((a, o) => Math.max(a, parseInt(String(o.order_number || "").replace(/\D/g, ""), 10) || 0), 0);
  return plan;
}

function movementPaymentFields(op) {
  const isCheque = op?.payment_method === "CHEQUE";
  return {
    payment_method: op?.payment_method || null,
    is_cheque: isCheque,
    cheque_number: isCheque ? op.cheque_number : null,
    cheque_bank: isCheque ? op.cheque_bank : null,
    cheque_due_date: isCheque ? op.cheque_due_date : null,
    bank: isCheque ? op.cheque_bank || op.bank || null : op?.bank || null,
    paycheck_id: op?.paycheck_id || null,
  };
}

async function createControlInvoice(log, cf, amount, op) {
  const movement = await insertRow(log, "account_movements", {
    type: "EGRESO",
    responsible: MIGRATED_RESPONSIBLE,
    movement_kind: "UNICA VEZ",
    date: day(cf.date),
    amount: round2(amount),
    description: cf.description || `Factura ${String(cf.reference).trim()}`,
    expense_category: "FACTURA",
    payment_pending: false,
    ...movementPaymentFields(op),
  });
  const invoice = await insertRow(log, "supplier_invoices", {
    supplier_id: parseInt(cf.provider, 10),
    account_movement_id: movement.id,
    amount: round2(abs(cf.net_amount ?? cf.amount)),
    total: round2(abs(cf.amount)),
    invoice_number: String(cf.reference).trim(),
    description: cf.description || null,
    document_date: day(cf.date),
    due_date: null,
  });
  return { movement, invoice };
}

async function moveTaxesAndCheques(log, item, invoice, movement) {
  for (const t of item.taxes) {
    await log.update("taxes", t.id, { supplier_invoice_id: invoice.id, invoice_id: null });
  }
  for (const p of item.cheques) {
    await log.update("paychecks", p.id, { movement_id: movement.id });
  }
}

async function migrateInvoice(item) {
  const log = new ChangeLog();
  const { cf, ops, taxes } = item;
  const paid = ops.reduce((a, o) => a + abs(o.amount), 0);
  const latest = ops[ops.length - 1];
  const { movement, invoice } = await createControlInvoice(log, cf, paid, latest);
  for (const op of ops) {
    await log.update("payment_orders", op.id, {
      supplier_invoice_id: invoice.id,
      account_movement_id: movement.id,
      cashflow_id: null,
    });
  }
  await moveTaxesAndCheques(log, item, invoice, movement);
  await log.softDelete("cashflow", cf.id);
  return {
    log,
    record_keys: [`MOV:${movement.id}`, ...ops.map((o) => `OP:${o.id}`)],
    note: `Cashflow #${cf.id} (${String(cf.reference).trim()}) → factura de Control #${invoice.id}, ${ops
      .map((o) => o.order_number)
      .join(", ")}. IVA: ${taxes.length} línea(s).`,
  };
}

async function migrateCompensation(item, orderNumber) {
  const log = new ChangeLog();
  const { cf, payment } = item;
  const method = PAYMENT_METHOD_MAP[payment.payment_method] || "EFECTIVO";
  const op = {
    order_number: `OP-${String(orderNumber).padStart(4, "0")}`,
    supplier_id: parseInt(cf.provider, 10),
    payment_method: method,
    amount: round2(abs(payment.amount)),
    description: payment.description || cf.description || null,
    payment_date: day(payment.date),
    bank: null,
  };
  const { movement, invoice } = await createControlInvoice(log, cf, abs(payment.amount), op);
  const created = await insertRow(log, "payment_orders", {
    ...op,
    supplier_invoice_id: invoice.id,
    account_movement_id: movement.id,
  });
  await moveTaxesAndCheques(log, item, invoice, movement);
  await log.softDelete("cashflow", cf.id);
  await log.softDelete("cashflow", payment.id);
  return {
    log,
    record_keys: [`MOV:${movement.id}`, `OP:${created.id}`],
    note: `Cashflow #${cf.id} (factura ${String(cf.reference).trim()}) + #${payment.id} (pago ${payment.payment_method}) → factura de Control #${invoice.id} y ${created.order_number}.`,
  };
}

function digits(x) {
  return String(x || "").replace(/\D/g, "");
}

/** Plan de los ingresos: ventas y notas de credito de proveedores. */
async function planIncomeMigration() {
  const [cashflow, taxes, clients, suppliers, invoices] = await Promise.all([
    fetchAll("cashflow"),
    fetchAll("taxes"),
    fetchAll("clients"),
    fetchAll("suppliers"),
    fetchAll("supplier_invoices"),
  ]);
  const ingresos = cashflow.filter((c) => !c.deleted_at && c.type === "INGRESO");
  const clientById = new Map(clients.map((c) => [c.id, c]));
  const supplierByCuit = new Map(
    suppliers.filter((s) => !s.deleted_at && digits(s.cuit)).map((s) => [digits(s.cuit), s])
  );
  const plan = { sales: [], creditNotes: [], skipped: [] };
  for (const cf of ingresos) {
    const cfTaxes = taxes.filter((t) => t.invoice_id === cf.id && t.supplier_invoice_id == null);
    if (cf.category === "NOTA DE CREDITO") {
      const client = clientById.get(parseInt(cf.provider, 10));
      const supplier = supplierByCuit.get(digits(client?.document_number));
      if (!supplier) {
        plan.skipped.push({ cf, reason: "Nota de crédito de un proveedor que no está dado de alta" });
        continue;
      }
      // Factura que acredita, si la descripcion la nombra ("NOTA DE CRÉDITO DE LA FC 10211").
      const fc = String(cf.description || "").match(/FC\s*0*(\d{3,8})/i)?.[1];
      const invoice = fc
        ? invoices.find(
            (i) =>
              !i.deleted_at &&
              i.supplier_id === supplier.id &&
              digits(i.invoice_number).replace(/^0+/, "").endsWith(fc)
          )
        : null;
      plan.creditNotes.push({ cf, supplier, invoice, taxes: cfTaxes });
      continue;
    }
    plan.sales.push({ cf, taxes: cfTaxes });
  }
  return plan;
}

async function migrateSale(item) {
  const log = new ChangeLog();
  const { cf, taxes } = item;
  const delivery = await insertRow(log, "deliveries", {
    client_id: parseInt(cf.provider, 10),
    amount: round2(abs(cf.net_amount ?? cf.amount)),
    total: round2(abs(cf.amount)),
    invoice_number: String(cf.reference || "").trim(),
    description: cf.description || null,
    due_date: day(cf.date),
    document_type: "FACTURA",
    type: null,
  });
  for (const t of taxes) {
    const { data, error } = await supabase
      .from("taxes_deliveries")
      .insert({ invoice_id: delivery.id, name: t.name, amount: t.amount })
      .select()
      .single();
    if (error) throw new Error(`taxes_deliveries: ${error.message}`);
    log.created("taxes_deliveries", data.id, { hard: true });
  }
  await log.softDelete("cashflow", cf.id);
  return {
    log,
    record_keys: [],
    note: `Cashflow #${cf.id} (venta ${String(cf.reference).trim()}) → Facturas Ventas #${delivery.id}. Impuestos: ${taxes.length}.`,
  };
}

async function migrateCreditNote(item, orderNumber) {
  const log = new ChangeLog();
  const { cf, supplier, invoice, taxes } = item;
  const iva = taxes.filter((t) => /^IVA$/i.test(t.name)).reduce((a, t) => a + abs(t.amount), 0);
  const op = await insertRow(log, "payment_orders", {
    order_number: `OP-${String(orderNumber).padStart(4, "0")}`,
    supplier_id: supplier.id,
    supplier_invoice_id: invoice?.id || null,
    account_movement_id: invoice?.account_movement_id || null,
    payment_method: "NOTA DE CREDITO",
    amount: round2(abs(cf.amount)),
    payment_date: day(cf.date),
    description: cf.description || null,
    credit_note_number: String(cf.reference || "").trim(),
    credit_note_net: round2(abs(cf.net_amount ?? cf.amount)),
    credit_note_iva: round2(iva),
    bank: null,
  });
  await log.softDelete("cashflow", cf.id);
  return {
    log,
    record_keys: [`OP:${op.id}`],
    note: `Cashflow #${cf.id} (nota de crédito ${String(cf.reference).trim()} de ${supplier.fantasy_name || supplier.name}) → ${op.order_number} con forma de pago nota de crédito${
      invoice ? ` sobre la factura ${invoice.invoice_number}` : ""
    }. A verificar contra ARCA.`,
  };
}

/**
 * Ejecuta la migracion. Cada egreso es una unidad: si falla, se vuelve atras
 * solo ese y se informa; los demas siguen.
 */
async function runMigration({ user = { id: null, username: "migracion" }, onProgress } = {}) {
  const plan = await planMigration();
  const result = { migrated: 0, compensations: 0, failed: [], skipped: plan.skipped, ingresos_sin_migrar: plan.ingresos, decision_ids: [] };
  let orderNumber = plan.maxOrderNumber;
  const units = [
    ...plan.invoices.map((it) => () => migrateInvoice(it)),
    ...plan.compensations.map((it) => () => migrateCompensation(it, ++orderNumber)),
  ];
  const income = await planIncomeMigration();
  result.sales = 0;
  result.credit_notes = 0;
  result.skipped = result.skipped.concat(income.skipped);
  const egresoUnits = units.length;
  units.push(
    ...income.sales.map((it) => async () => ({ ...(await migrateSale(it)), kind: "sale" })),
    ...income.creditNotes.map((it) => async () => ({ ...(await migrateCreditNote(it, ++orderNumber)), kind: "credit_note" }))
  );
  let i = 0;
  for (const unit of units) {
    i += 1;
    let r = null;
    try {
      r = await unit();
      const d = await saveDecision({
        action: "migrate",
        bank: null,
        record_keys: r.record_keys,
        note: r.note,
        changes: r.log.changes,
        user,
      });
      result.decision_ids.push(d.id);
      if (r.kind === "sale") result.sales += 1;
      else if (r.kind === "credit_note") result.credit_notes += 1;
      else if (i <= plan.invoices.length) result.migrated += 1;
      else if (i <= egresoUnits) result.compensations += 1;
    } catch (e) {
      if (r?.log?.changes?.length) await undoChanges(r.log.changes);
      result.failed.push({ unit: i, error: e.message });
    }
    if (onProgress && i % 50 === 0) onProgress(i, units.length);
  }
  return result;
}

/** Deshace toda la migracion, en orden inverso. */
async function undoMigration() {
  const { data, error } = await supabase
    .from(DECISIONS_TABLE)
    .select("*")
    .eq("action", "migrate")
    .is("undone_at", null)
    .order("id", { ascending: false });
  if (error) throw error;
  for (const d of data || []) {
    await undoChanges(d.changes);
    const { error: upErr } = await supabase
      .from(DECISIONS_TABLE)
      .update({ undone_at: new Date().toISOString() })
      .eq("id", d.id);
    if (upErr) throw upErr;
  }
  return { undone: (data || []).length };
}

module.exports = { planMigration, planIncomeMigration, runMigration, undoMigration };
