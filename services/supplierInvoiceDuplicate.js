"use strict";

const supabase = require("../controllers/db");

function normalizeInvoiceNumber(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function buildDuplicateInvoiceError(existing) {
  const num = existing?.invoice_number || "";
  return num
    ? `Ya existe la factura ${num} para este proveedor.`
    : "Ya existe una factura con ese número para este proveedor.";
}

async function findDuplicateSupplierInvoice({
  supplierId,
  invoiceNumber,
  excludeInvoiceId = null,
  excludeMovementId = null,
}) {
  const supplier = parseInt(supplierId, 10);
  const norm = normalizeInvoiceNumber(invoiceNumber);
  if (!Number.isFinite(supplier) || supplier <= 0 || !norm) {
    return null;
  }

  const excludeInvId =
    excludeInvoiceId != null ? parseInt(excludeInvoiceId, 10) : null;
  const excludeMovId =
    excludeMovementId != null ? parseInt(excludeMovementId, 10) : null;

  const { data: invoices, error: invErr } = await supabase
    .from("supplier_invoices")
    .select("id, invoice_number, account_movement_id")
    .eq("supplier_id", supplier)
    .is("deleted_at", null);

  if (invErr) throw invErr;

  for (const inv of invoices || []) {
    if (excludeInvId && inv.id === excludeInvId) continue;
    if (excludeMovId && inv.account_movement_id === excludeMovId) continue;
    if (normalizeInvoiceNumber(inv.invoice_number) === norm) {
      return {
        source: "supplier_invoice",
        id: inv.id,
        invoice_number: inv.invoice_number,
      };
    }
  }

  const { data: movements, error: movErr } = await supabase
    .from("account_movements")
    .select("id, invoice_number")
    .eq("supplier_id", supplier)
    .is("deleted_at", null)
    .not("invoice_number", "is", null);

  if (movErr) throw movErr;

  for (const mov of movements || []) {
    if (excludeMovId && mov.id === excludeMovId) continue;
    if (normalizeInvoiceNumber(mov.invoice_number) === norm) {
      return {
        source: "account_movement",
        id: mov.id,
        invoice_number: mov.invoice_number,
      };
    }
  }

  // Egresos de Cashflow (modulo viejo) todavia activos con el mismo numero.
  const { data: cashflow, error: cfErr } = await supabase
    .from("cashflow")
    .select("id, reference")
    .eq("type", "EGRESO")
    .eq("provider", String(supplier))
    .is("deleted_at", null)
    .not("reference", "is", null);

  if (cfErr) throw cfErr;

  for (const cf of cashflow || []) {
    if (normalizeInvoiceNumber(cf.reference) === norm) {
      return {
        source: "cashflow",
        id: cf.id,
        invoice_number: cf.reference,
      };
    }
  }

  return null;
}

/**
 * Numero "aplastado": letra + digitos sin ceros. Sirve para detectar la misma
 * factura escrita de otra forma (C2238 / C000200000238, o un cero de menos).
 * Puede dar falsos parecidos (0001-00000010 y 0001-00000100), por eso solo se
 * usa para avisar, nunca para bloquear.
 */
function squashInvoiceNumber(value) {
  const str = String(value || "").toUpperCase();
  const letter = (str.match(/[A-Z]/) || [""])[0];
  const digits = str.replace(/\D/g, "").replace(/0/g, "");
  return digits ? `${letter}${digits}` : "";
}

/**
 * Facturas del mismo proveedor con un numero parecido (en Control o en un
 * egreso de Cashflow todavia activo). No incluye la que es identica.
 */
async function findSimilarSupplierInvoices({
  supplierId,
  invoiceNumber,
  excludeInvoiceId = null,
  excludeMovementId = null,
}) {
  const supplier = parseInt(supplierId, 10);
  const squashed = squashInvoiceNumber(invoiceNumber);
  const norm = normalizeInvoiceNumber(invoiceNumber);
  if (!Number.isFinite(supplier) || supplier <= 0 || !squashed) return [];

  const [{ data: invoices, error: invErr }, { data: cashflow, error: cfErr }] =
    await Promise.all([
      supabase
        .from("supplier_invoices")
        .select("id, invoice_number, account_movement_id, total, document_date")
        .eq("supplier_id", supplier)
        .is("deleted_at", null),
      supabase
        .from("cashflow")
        .select("id, reference, amount, date")
        .eq("type", "EGRESO")
        .eq("provider", String(supplier))
        .is("deleted_at", null)
        .not("reference", "is", null),
    ]);
  if (invErr) throw invErr;
  if (cfErr) throw cfErr;

  const out = [];
  for (const inv of invoices || []) {
    if (excludeInvoiceId && inv.id === parseInt(excludeInvoiceId, 10)) continue;
    if (excludeMovementId && inv.account_movement_id === parseInt(excludeMovementId, 10)) continue;
    if (normalizeInvoiceNumber(inv.invoice_number) === norm) continue;
    if (squashInvoiceNumber(inv.invoice_number) === squashed) {
      out.push({
        source: "supplier_invoice",
        id: inv.id,
        invoice_number: inv.invoice_number,
        total: inv.total,
        date: inv.document_date,
      });
    }
  }
  for (const cf of cashflow || []) {
    if (squashInvoiceNumber(cf.reference) === squashed) {
      out.push({
        source: "cashflow",
        id: cf.id,
        invoice_number: cf.reference,
        total: Math.abs(Number(cf.amount) || 0),
        date: String(cf.date || "").slice(0, 10),
      });
    }
  }
  return out;
}

async function assertNoDuplicateSupplierInvoice(options) {
  const existing = await findDuplicateSupplierInvoice(options);
  if (existing) {
    const err = new Error(buildDuplicateInvoiceError(existing));
    err.code = "DUPLICATE_INVOICE";
    err.existing = existing;
    throw err;
  }
}

module.exports = {
  normalizeInvoiceNumber,
  buildDuplicateInvoiceError,
  findDuplicateSupplierInvoice,
  findSimilarSupplierInvoices,
  squashInvoiceNumber,
  assertNoDuplicateSupplierInvoice,
};
