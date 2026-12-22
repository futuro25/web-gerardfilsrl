"use strict";

const supabase = require("../controllers/db");
const { normalizeInvoiceNumber } = require("./supplierInvoiceDuplicate");

function parseNum(value) {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

function absMoney(value) {
  return Math.abs(parseNum(value));
}

function invoiceDedupKey(supplierOrClientId, reference) {
  const sid = supplierOrClientId != null ? String(supplierOrClientId) : "";
  const ref = normalizeInvoiceNumber(reference);
  if (!sid || !ref) return null;
  return `${sid}:${ref}`;
}

function mapSupplier(supplier) {
  if (!supplier) return {};
  return {
    id: supplier.id,
    name: supplier.fantasy_name || supplier.name || "",
    fantasy_name: supplier.fantasy_name || null,
    cuit: supplier.cuit || null,
  };
}

function mapClient(client) {
  if (!client) return {};
  const docType = String(client.document_type || "").toUpperCase();
  const cuit =
    docType === "CUIT" || docType === "CUIL" ? client.document_number : null;
  const fullName = [client.name, client.last_name].filter(Boolean).join(" ");
  return {
    id: client.id,
    name: client.fantasy_name || fullName || "",
    fantasy_name: client.fantasy_name || null,
    cuit: cuit || null,
    document_number: client.document_number || null,
    document_type: client.document_type || null,
  };
}

function mapTaxes(rows) {
  return (rows || []).map((t) => ({
    id: t.id,
    name: t.name,
    amount: parseNum(t.amount),
  }));
}

async function fetchTaxesBySupplierInvoiceIds(supplierInvoiceIds) {
  if (!supplierInvoiceIds.length) return {};
  const { data, error } = await supabase
    .from("taxes")
    .select("id, supplier_invoice_id, name, amount")
    .in("supplier_invoice_id", supplierInvoiceIds);
  if (error) throw error;

  const map = {};
  (data || []).forEach((t) => {
    if (!map[t.supplier_invoice_id]) map[t.supplier_invoice_id] = [];
    map[t.supplier_invoice_id].push({
      id: t.id,
      name: t.name,
      amount: t.amount,
    });
  });
  return map;
}

async function fetchTaxesByCashflowIds(cashflowIds) {
  if (!cashflowIds.length) return {};
  const { data, error } = await supabase
    .from("taxes")
    .select("id, invoice_id, name, amount")
    .in("invoice_id", cashflowIds);
  if (error) throw error;

  const map = {};
  (data || []).forEach((t) => {
    if (!map[t.invoice_id]) map[t.invoice_id] = [];
    map[t.invoice_id].push({ id: t.id, name: t.name, amount: t.amount });
  });
  return map;
}

async function fetchTaxesByDeliveryIds(deliveryIds) {
  if (!deliveryIds.length) return {};
  const { data, error } = await supabase
    .from("taxes_deliveries")
    .select("id, invoice_id, name, amount")
    .in("invoice_id", deliveryIds);
  if (error) throw error;

  const map = {};
  (data || []).forEach((t) => {
    if (!map[t.invoice_id]) map[t.invoice_id] = [];
    map[t.invoice_id].push({ id: t.id, name: t.name, amount: t.amount });
  });
  return map;
}

function dedupeFiscalRecords(items) {
  const byKey = new Map();

  const score = (item) => {
    let s = 0;
    if (item.source === "control" || item.source === "delivery") s += 10;
    s += (item.taxes || []).length;
    if (item.net_amount > 0) s += 1;
    return s;
  };

  // Orden fijo: ante dos registros con el mismo numero y el mismo puntaje, el
  // libro elige siempre el mismo (no el que la base devuelva primero).
  const ordered = [...items].sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
  ordered.forEach((item) => {
    const baseKey = invoiceDedupKey(
      item.supplier?.id ?? item.client?.id,
      item.reference
    );
    // Una NC puede compartir numeracion con una factura: no se mezclan.
    const key = baseKey && item.document_type === "NC" ? `NC:${baseKey}` : baseKey;
    if (!key) {
      byKey.set(`${item.source}-${item.id}`, item);
      return;
    }
    const existing = byKey.get(key);
    if (!existing || score(item) > score(existing)) {
      byKey.set(key, item);
    }
  });

  return Array.from(byKey.values()).sort((a, b) =>
    String(b.date || "").localeCompare(String(a.date || ""))
  );
}

/**
 * Lleva el número de una NC al formato de las facturas ("A0001-00000123").
 * La letra, si no se cargó, se toma de la factura que cancela.
 */
function normalizeComprobanteReference(raw, fallbackLetter = "") {
  const str = String(raw || "").trim().toUpperCase();
  if (!str) return "";
  const letterMatch = str.match(/[A-Z]/);
  const letter = letterMatch ? letterMatch[0] : String(fallbackLetter || "").toUpperCase();
  const groups = str.match(/\d+/g) || [];
  let pv;
  let num;
  if (groups.length >= 2) {
    pv = groups[groups.length - 2];
    num = groups[groups.length - 1];
  } else if (groups.length === 1 && groups[0].length > 8) {
    pv = groups[0].slice(0, groups[0].length - 8);
    num = groups[0].slice(-8);
  } else {
    pv = "0";
    num = groups[0] || "0";
  }
  // El punto de venta puede tener 5 digitos (ej. 11757).
  return `${letter}${pv.replace(/^0+/, "").slice(-5).padStart(4, "0")}-${num.slice(-8).padStart(8, "0")}`;
}

/**
 * Punto de venta y numero del comprobante, para el Libro IVA Digital.
 * `reference_valid` es false cuando el numero cargado no alcanza para saberlos
 * (por ejemplo "B134"): hay que corregirlo con el comprobante en la mano.
 */
function withVoucherParts(item) {
  const raw = String(item.reference || "").trim().toUpperCase();
  const normalized = normalizeComprobanteReference(raw);
  const [, pv = "0000", num = "00000000"] = normalized.match(/^[A-Z]?(\d{4,5})-(\d{8})$/) || [];
  const letter = (raw.match(/[A-Z]/) || [""])[0];
  const digits = raw.replace(/\D/g, "");
  const valid =
    Boolean(letter) && Number(pv) > 0 && Number(num) > 0 && (digits.length >= 9 || /-/.test(raw));
  return {
    ...item,
    letter,
    pto_vta: pv,
    numero: num,
    reference_normalized: normalized,
    reference_valid: valid,
  };
}

/**
 * Notas de crédito de proveedores aplicadas como forma de pago en una OP.
 * Van al libro como comprobante NC (restan crédito fiscal). Se agrupan por
 * proveedor + número, por si una misma NC se usó en más de una factura.
 */
async function buildComprasCreditNotes(from, to, supplierById) {
  const { data: orders, error } = await supabase
    .from("payment_orders")
    .select("*")
    .eq("payment_method", "NOTA DE CREDITO")
    .gte("payment_date", from)
    .lte("payment_date", to)
    .is("deleted_at", null);
  if (error) throw error;

  // Sin neto/IVA discriminado (migración sin correr) no se puede informar.
  const rows = (orders || []).filter(
    (o) =>
      String(o.credit_note_number || "").trim() &&
      o.credit_note_net != null &&
      o.credit_note_iva != null
  );
  if (!rows.length) return [];

  const invoiceIds = [
    ...new Set(rows.map((o) => o.supplier_invoice_id).filter((id) => id != null)),
  ];
  const invoiceById = {};
  if (invoiceIds.length) {
    const { data: invoices, error: invErr } = await supabase
      .from("supplier_invoices")
      .select("id, supplier_id, invoice_number")
      .in("id", invoiceIds);
    if (invErr) throw invErr;
    (invoices || []).forEach((inv) => {
      invoiceById[inv.id] = inv;
    });
  }

  const byKey = new Map();
  rows.forEach((o) => {
    const invoice = invoiceById[o.supplier_invoice_id] || null;
    const supplierId = o.supplier_id ?? invoice?.supplier_id ?? null;
    const reference = normalizeComprobanteReference(
      o.credit_note_number,
      String(invoice?.invoice_number || "").trim().charAt(0)
    );
    const key = `${supplierId}:${normalizeInvoiceNumber(reference)}`;
    const total = absMoney(o.amount);
    const net = absMoney(o.credit_note_net);
    const iva = absMoney(o.credit_note_iva);
    const existing = byKey.get(key);
    if (existing) {
      existing.total += total;
      existing.net_amount += net;
      existing.amount = existing.total;
      existing.taxes[0].amount += iva;
      existing.payment_order_ids.push(o.id);
      if (o.payment_date && o.payment_date < existing.date) {
        existing.date = String(o.payment_date).slice(0, 10);
      }
      return;
    }
    byKey.set(key, {
      id: `credit-note-${o.id}`,
      source: "credit_note",
      document_type: "NC",
      reference,
      date: o.payment_date ? String(o.payment_date).slice(0, 10) : "",
      total,
      net_amount: net,
      amount: total,
      taxes: [{ id: null, name: "IVA", amount: iva }],
      supplier: mapSupplier(supplierById[supplierId]),
      invoice_number: invoice?.invoice_number || null,
      payment_order_ids: [o.id],
    });
  });

  return Array.from(byKey.values()).map((item) => ({
    ...item,
    total: roundMoney(item.total),
    amount: roundMoney(item.amount),
    net_amount: roundMoney(item.net_amount),
    taxes: item.taxes.map((t) => ({ ...t, amount: roundMoney(t.amount) })),
  }));
}

function roundMoney(value) {
  return Math.round(parseNum(value) * 100) / 100;
}

/**
 * Notas de credito de proveedores cargadas en Cashflow como "ingreso" con
 * categoria NOTA DE CREDITO (el proveedor figura como cliente, con su CUIT).
 * Son comprobantes de compra: van al Libro IVA Compras restando.
 */
async function buildCashflowSupplierCreditNotes(from, to, suppliers) {
  const { data: rows, error } = await supabase
    .from("cashflow")
    .select("id, amount, net_amount, date, reference, provider, category")
    .eq("type", "INGRESO")
    .eq("category", "NOTA DE CREDITO")
    .gte("date", from)
    .lte("date", to)
    .is("deleted_at", null);
  if (error) throw error;
  if (!rows?.length) return [];

  const { data: clients, error: cliErr } = await supabase
    .from("clients")
    .select("id, document_number");
  if (cliErr) throw cliErr;
  const digits = (x) => String(x || "").replace(/\D/g, "");
  const cuitByClient = {};
  (clients || []).forEach((c) => {
    cuitByClient[c.id] = digits(c.document_number);
  });
  const supplierByCuit = {};
  (suppliers || []).forEach((s) => {
    if (digits(s.cuit)) supplierByCuit[digits(s.cuit)] = s;
  });

  const taxesByCashflow = await fetchTaxesByCashflowIds(rows.map((r) => r.id));
  return rows.map((cf) => {
    const total = absMoney(cf.amount);
    return {
      id: `cashflow-nc-${cf.id}`,
      source: "cashflow",
      document_type: "NC",
      reference: String(cf.reference || "").trim(),
      date: cf.date ? String(cf.date).slice(0, 10) : "",
      total,
      net_amount: cf.net_amount != null ? absMoney(cf.net_amount) : total,
      amount: total,
      taxes: mapTaxes(taxesByCashflow[cf.id] || []),
      supplier: mapSupplier(supplierByCuit[cuitByClient[+cf.provider]]),
    };
  });
}

async function buildComprasComprobantes(from, to) {
  const { data: suppliers, error: supErr } = await supabase
    .from("suppliers")
    .select("id, name, fantasy_name, cuit")
    .is("deleted_at", null);
  if (supErr) throw supErr;

  const supplierById = {};
  (suppliers || []).forEach((s) => {
    supplierById[s.id] = s;
  });

  const { data: controlRows, error: ctrlErr } = await supabase
    .from("supplier_invoices")
    .select(
      "id, supplier_id, invoice_number, document_date, amount, total, created_at"
    )
    .gte("document_date", from)
    .lte("document_date", to)
    .is("deleted_at", null);
  if (ctrlErr) throw ctrlErr;

  const { data: cashflowRows, error: cfErr } = await supabase
    .from("cashflow")
    .select("id, amount, net_amount, date, reference, provider")
    .eq("type", "EGRESO")
    .gte("date", from)
    .lte("date", to)
    .is("deleted_at", null)
    .not("reference", "is", null);
  if (cfErr) throw cfErr;

  const taxesByInvoice = await fetchTaxesBySupplierInvoiceIds(
    (controlRows || []).map((r) => r.id)
  );
  const taxesByCashflow = await fetchTaxesByCashflowIds(
    (cashflowRows || []).map((r) => r.id)
  );

  const controlItems = (controlRows || [])
    .filter((inv) => String(inv.invoice_number || "").trim())
    .map((inv) => {
      const taxes = mapTaxes(taxesByInvoice[inv.id] || []);
      const net = absMoney(inv.amount);
      const total = absMoney(inv.total ?? inv.amount);
      return {
        id: `control-${inv.id}`,
        source: "control",
        reference: String(inv.invoice_number).trim(),
        date: inv.document_date || inv.created_at?.slice?.(0, 10) || "",
        total,
        net_amount: net,
        amount: total,
        taxes,
        supplier: mapSupplier(supplierById[inv.supplier_id]),
      };
    });

  const cashflowItems = (cashflowRows || [])
    .filter((cf) => String(cf.reference || "").trim())
    .map((cf) => {
      const taxes = mapTaxes(taxesByCashflow[cf.id] || []);
      const total = absMoney(cf.amount);
      const net =
        cf.net_amount != null ? absMoney(cf.net_amount) : total;
      return {
        id: `cashflow-${cf.id}`,
        source: "cashflow",
        reference: String(cf.reference).trim(),
        date: cf.date ? String(cf.date).slice(0, 10) : "",
        total,
        net_amount: net,
        amount: total,
        taxes,
        supplier: mapSupplier(supplierById[cf.provider]),
      };
    });

  // Las NC van aparte del deduplicado de facturas: comparten numeración con
  // ellas por proveedor y se agruparían con una factura del mismo número.
  const creditNoteItems = await buildComprasCreditNotes(from, to, supplierById);
  const cashflowCreditNotes = await buildCashflowSupplierCreditNotes(
    from,
    to,
    suppliers || []
  );

  return [
    ...dedupeFiscalRecords([...controlItems, ...cashflowItems]),
    ...creditNoteItems,
    ...cashflowCreditNotes,
  ]
    .map(withVoucherParts)
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
}

async function buildVentasComprobantes(from, to) {
  const { data: clients, error: cliErr } = await supabase
    .from("clients")
    .select(
      "id, name, last_name, fantasy_name, document_number, document_type"
    )
    .is("deleted_at", null);
  if (cliErr) throw cliErr;

  const clientById = {};
  (clients || []).forEach((c) => {
    clientById[c.id] = c;
  });

  const { data: cashflowRowsAll, error: cfErr } = await supabase
    .from("cashflow")
    .select("id, amount, net_amount, date, reference, provider, category")
    .eq("type", "INGRESO")
    .gte("date", from)
    .lte("date", to)
    .is("deleted_at", null);
  if (cfErr) throw cfErr;
  // Las "NOTA DE CREDITO" de Cashflow son notas recibidas de proveedores: van
  // al Libro IVA Compras (buildCashflowSupplierCreditNotes), no a Ventas.
  const cashflowRows = (cashflowRowsAll || []).filter(
    (r) => r.category !== "NOTA DE CREDITO"
  );

  const { data: deliveryRows, error: delErr } = await supabase
    .from("deliveries")
    .select(
      "*"
    )
    .is("deleted_at", null);
  if (delErr) throw delErr;

  // due_date es timestamptz ("2025-03-31T00:00:00+00:00"): se compara solo la
  // fecha, si no las ventas del ultimo dia del mes quedan afuera del libro.
  const filteredDeliveries = (deliveryRows || []).filter((d) => {
    const date = String(d.due_date || d.created_at || "").slice(0, 10);
    return date && date >= from && date <= to;
  });

  const taxesByCashflow = await fetchTaxesByCashflowIds(
    (cashflowRows || []).map((r) => r.id)
  );
  const taxesByDelivery = await fetchTaxesByDeliveryIds(
    filteredDeliveries.map((r) => r.id)
  );

  const cashflowItems = (cashflowRows || [])
    .filter((cf) => String(cf.reference || "").trim())
    .map((cf) => {
      const taxes = mapTaxes(taxesByCashflow[cf.id] || []);
      const total = absMoney(cf.amount);
      const net =
        cf.net_amount != null ? absMoney(cf.net_amount) : total;
      return {
        id: `cashflow-${cf.id}`,
        source: "cashflow",
        reference: String(cf.reference).trim(),
        date: cf.date ? String(cf.date).slice(0, 10) : "",
        total,
        net_amount: net,
        amount: total,
        taxes,
        client: mapClient(clientById[+cf.provider]),
      };
    });

  const deliveryItems = filteredDeliveries
    .filter((d) => String(d.invoice_number || "").trim())
    .map((d) => {
      const taxes = mapTaxes(taxesByDelivery[d.id] || []);
      const net = absMoney(d.amount);
      const total = absMoney(d.total ?? d.amount);
      const date = String(d.due_date || d.created_at || "").slice(0, 10);
      return {
        id: `delivery-${d.id}`,
        source: "delivery",
        document_type: d.document_type === "NC" ? "NC" : undefined,
        reference: String(d.invoice_number).trim(),
        date,
        total,
        net_amount: net,
        amount: total,
        taxes,
        client: mapClient(clientById[d.client_id]),
      };
    });

  return dedupeFiscalRecords([...cashflowItems, ...deliveryItems]).map(
    withVoucherParts
  );
}

module.exports = {
  normalizeComprobanteReference,
  buildComprasComprobantes,
  buildVentasComprobantes,
};
