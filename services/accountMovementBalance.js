"use strict";

const supabase = require("../controllers/db");
const { isOwnBanksTransfer } = require("./accountMovementTransfer");
const {
  getPaidAmountsByInvoiceIds,
  getRetentionAmountsByInvoiceIds,
  isInvoiceFullyPaid,
  invoiceTotal,
} = require("./invoicePaymentSummary");

/**
 * Movimientos creados por la migracion de Cashflow (services/cashflowMigration).
 * Son pagos que ya estaban reflejados en el saldo inicial cargado en Control o
 * que nunca pasaron por Control: no cuentan en el saldo de los bancos.
 * Se identifican por las decisiones "migrate" vigentes de la conciliacion, y
 * por las "arca" que marcan compras cuyo pago ya figura en otro registro.
 */
async function getMigratedMovementIds() {
  const { data, error } = await supabase
    .from("bank_reconciliation_decisions")
    .select("record_keys")
    .in("action", ["migrate", "arca"])
    .is("undone_at", null);

  if (error) {
    if (/does not exist|schema cache/i.test(error.message)) return [];
    throw error;
  }
  const ids = [];
  (data || []).forEach((d) =>
    (d.record_keys || []).forEach((k) => {
      const m = String(k).match(/^MOV:(\d+)$/);
      if (m) ids.push(Number(m[1]));
    })
  );
  return ids;
}

/** Egresos sin factura cargados como pendientes de pago. */
async function getManualPendingMovementIds() {
  const { data, error } = await supabase
    .from("account_movements")
    .select("id")
    .eq("payment_pending", true)
    .is("deleted_at", null);

  if (error) throw error;
  return (data || []).map((m) => m.id);
}

/**
 * Movimientos vinculados a factura de proveedor sin saldar y egresos pendientes
 * de pago no impactan saldo de caja.
 */
async function getBalanceExcludedMovementIds() {
  const { data: invoices, error: invErr } = await supabase
    .from("supplier_invoices")
    .select("id, account_movement_id, amount, total")
    .is("deleted_at", null);

  if (invErr) throw invErr;

  const invoiceIds = (invoices || []).map((inv) => inv.id);
  const paidByInvoiceId = await getPaidAmountsByInvoiceIds(invoiceIds);
  const retentionByInvoiceId = await getRetentionAmountsByInvoiceIds(invoiceIds);

  const excluded = new Set();
  (invoices || []).forEach((inv) => {
    if (inv.account_movement_id == null) return;
    const paid = paidByInvoiceId[inv.id] || 0;
    const retention = retentionByInvoiceId[inv.id] || 0;
    if (!isInvoiceFullyPaid(inv, paid, retention)) {
      excluded.add(inv.account_movement_id);
    }
  });

  const manualPendingIds = await getManualPendingMovementIds();
  manualPendingIds.forEach((id) => excluded.add(id));

  // Una factura cancelada con nota de credito no mueve plata.
  const { data: creditNotes, error: cnErr } = await supabase
    .from("account_movements")
    .select("id")
    .eq("payment_method", "NOTA DE CREDITO")
    .is("deleted_at", null);
  if (cnErr) throw cnErr;
  (creditNotes || []).forEach((m) => excluded.add(m.id));

  const migratedIds = await getMigratedMovementIds();
  migratedIds.forEach((id) => excluded.add(id));

  return excluded;
}

/**
 * Una transferencia entre cuentas propias no cambia cuánta plata hay: solo la
 * cambia de banco. Se descuenta del saldo global (y de los saldos futuros) acá,
 * en un único lugar; el saldo por banco la suma aparte, con signo en cada cuenta.
 *
 * Requiere que la fila traiga `type` y `expense_category`.
 */
function movementCountsInBalance(movement, excludedIds) {
  if (isOwnBanksTransfer(movement)) return false;
  return !excludedIds.has(movement.id);
}

module.exports = {
  getMigratedMovementIds,
  getManualPendingMovementIds,
  getBalanceExcludedMovementIds,
  movementCountsInBalance,
};
