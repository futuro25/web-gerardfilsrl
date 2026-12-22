"use strict";

/**
 * Conciliacion bancaria: cruza los extractos (data/bank_statements/*.json)
 * contra las OPs y los movimientos de cuenta del sistema, y devuelve lo que
 * necesita atencion: duplicados, diferencias, lineas del banco sin registro,
 * registros sin linea del banco y gastos bancarios sin cargar.
 *
 * El cruce es el mismo que se uso para los reportes de conciliacion de 2026:
 *   1. Importe exacto dentro de una ventana de fechas (transferencias +-10
 *      dias, cheques -6..+45), prefiriendo mismo CUIT.
 *   2. Una linea del banco = varios registros (mismo CUIT, numero de cheque,
 *      nombre o misma fecha).
 *   3. Un registro = varias lineas del banco.
 *   4. Diferencia de importe cuando coincide CUIT, cheque o nombre.
 *   5. Mismo importe con fecha lejana (hasta 75 dias).
 *   6. Duplicados: registros sin linea del banco que repiten otro registro.
 *
 * Las decisiones guardadas en bank_reconciliation_decisions se aplican antes
 * del cruce: vinculos forzados, lineas ignoradas, registros pendientes y
 * duplicados que se decidio conservar.
 */

const fs = require("fs");
const path = require("path");
const supabase = require("../controllers/db");

const STATEMENTS_DIR = path.join(__dirname, "..", "data", "bank_statements");
const DECISIONS_TABLE = "bank_reconciliation_decisions";

const BANK_FEE = {
  GALICIA: /^(IMP\.|IMPUESTO|IVA|PERCEP|COM\.|COMISION|ING\. BRUTOS|INTERES)/,
  PROVINCIA: /IMP\.|IMPUESTO|COMISION|^IVA$|PERCEP|INTERES NOMINAL|SELLOS/,
};
const SYSTEM_FEE =
  /COMISION|IMPUESTO AL|^IVA$|PERCEPCION|INGRESOS BRUTOS|SELLOS|INTERES|LEY 25413/i;
const OP_METHODS = new Set([
  "TRANSFERENCIA",
  "CHEQUE",
  "DEBITO AUTOMATICO",
  "TARJETA DE DEBITO",
]);
const EPS = 0.005;

// ---------------------------------------------------------------- helpers

function digits(x) {
  return String(x ?? "").replace(/\D/g, "");
}

function day(d) {
  return String(d || "").slice(0, 10);
}

function toDays(d) {
  const [y, m, dd] = day(d).split("-").map(Number);
  return Date.UTC(y, m - 1, dd) / 86400000;
}

function daysBetween(a, b) {
  return toDays(b) - toDays(a);
}

function addDays(d, n) {
  const t = new Date((toDays(d) + n) * 86400000);
  return t.toISOString().slice(0, 10);
}

function month(d) {
  return day(d).slice(0, 7);
}

function ars(v) {
  const n = Math.abs(Number(v) || 0);
  return (
    "$ " +
    n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  );
}

function ddmm(d) {
  const s = day(d);
  return `${s.slice(8, 10)}/${s.slice(5, 7)}`;
}

function norm(x) {
  return String(x || "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

function chqTail(x) {
  const s = digits(x);
  return s ? s.slice(-4) : "";
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function combos(items, n, start = 0, acc = [], out = []) {
  if (acc.length === n) {
    out.push(acc.slice());
    return out;
  }
  for (let i = start; i < items.length; i++) {
    acc.push(items[i]);
    combos(items, n, i + 1, acc, out);
    acc.pop();
  }
  return out;
}

function findCombo(target, cands, maxN = 4) {
  // Primero suma exacta; si no hay, se acepta hasta $1 de diferencia (centavos).
  for (const tol of [EPS, 1.0]) {
    for (let n = 2; n <= maxN; n++) {
      for (const c of combos(cands, n)) {
        const s = c.reduce((a, x) => a + x.amt, 0);
        if (Math.abs(s - target) < tol) return c;
      }
    }
  }
  return null;
}

async function fetchAll(table, select = "*") {
  let out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from(table)
      .select(select)
      .range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out = out.concat(data || []);
    if (!data || data.length < 1000) break;
  }
  return out;
}

// ---------------------------------------------------------------- statements

let statementsCache = null;

function loadStatements() {
  if (statementsCache) return statementsCache;
  const files = fs
    .readdirSync(STATEMENTS_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();
  statementsCache = files.map((f) => {
    const file = f.replace(/\.json$/, "");
    const st = JSON.parse(fs.readFileSync(path.join(STATEMENTS_DIR, f), "utf8"));
    const fee = BANK_FEE[st.bank] || BANK_FEE.GALICIA;
    const lines = st.lines.map((r, idx) => {
      const det = r.det || [];
      let cuit = "";
      for (const t of det) {
        const m = String(t).trim().match(/^(\d{11})$/) || String(t).match(/\((\d{11})\)/);
        if (m) {
          cuit = m[1];
          break;
        }
      }
      const who =
        st.bank === "GALICIA" && det[0] && !/^[\d ]+$/.test(det[0]) ? det[0] : "";
      return {
        key: `${file}#${idx}`,
        file,
        bank: st.bank,
        date: r.date,
        desc: r.desc,
        det,
        amt: r.amt,
        saldo: r.saldo,
        cuit,
        who,
        fee: fee.test(r.desc),
      };
    });
    return {
      file,
      bank: st.bank,
      account: st.account,
      period_from: st.period_from,
      period_to: st.period_to,
      open: st.open,
      close: st.close,
      source: st.source,
      lines,
    };
  });
  return statementsCache;
}

function statementLineByKey() {
  const map = new Map();
  for (const st of loadStatements()) for (const l of st.lines) map.set(l.key, l);
  return map;
}

// ---------------------------------------------------------------- system data

async function loadSystemData() {
  const [movements, orders, suppliers, invoices, cashflow, decisions] =
    await Promise.all([
      fetchAll("account_movements"),
      fetchAll("payment_orders"),
      fetchAll("suppliers", "id,name,fantasy_name,cuit"),
      fetchAll(
        "supplier_invoices",
        "id,invoice_number,total,amount,document_date,image_key,deleted_at,supplier_id,account_movement_id"
      ),
      fetchAll("cashflow", "id,reference,amount,date,description,deleted_at,provider"),
      loadDecisions(),
    ]);
  return { movements, orders, suppliers, invoices, cashflow, decisions };
}

async function loadDecisions() {
  const { data, error } = await supabase
    .from(DECISIONS_TABLE)
    .select("*")
    .is("undone_at", null)
    .order("created_at", { ascending: true });
  if (error) {
    // La tabla todavia no existe: se trabaja sin decisiones guardadas.
    if (/does not exist|schema cache/i.test(error.message)) return [];
    throw new Error(`${DECISIONS_TABLE}: ${error.message}`);
  }
  return data || [];
}

function supplierName(s) {
  return String(s?.fantasy_name || s?.name || "").trim();
}

/**
 * Arma los registros del sistema que mueven plata de un banco propio.
 * Mismo criterio que el reporte: las OPs pagadas por banco y los movimientos
 * que no son el egreso de una OP.
 */
function buildSystemItems(bank, data, ctx) {
  const { suppliersById, invoicesById, cashflowById } = ctx;
  const activeOrders = data.orders.filter((p) => !p.deleted_at);
  const movWithOp = new Set();
  for (const p of activeOrders) {
    if (p.account_movement_id) movWithOp.add(p.account_movement_id);
    if (p.source_movement_id) movWithOp.add(p.source_movement_id);
  }

  const items = [];
  for (const p of activeOrders) {
    if (!OP_METHODS.has(p.payment_method)) continue;
    const opBank = String(p.bank || p.cheque_bank || "GALICIA").toUpperCase();
    if (opBank !== bank) continue;
    const chq = p.payment_method === "CHEQUE";
    const dt = chq && p.cheque_due_date ? p.cheque_due_date : p.payment_date;
    if (!dt) continue;
    const s = suppliersById.get(p.supplier_id);
    const inv = p.supplier_invoice_id ? invoicesById.get(p.supplier_invoice_id) : null;
    const cf = p.cashflow_id ? cashflowById.get(p.cashflow_id) : null;
    let origin = "OP";
    let doc = "—";
    let docNum = "";
    let docAmt = 0;
    let attach = false;
    if (p.supplier_invoice_id) {
      origin = "Control";
      docNum = inv?.invoice_number || "";
      doc = `Factura ${docNum || "#" + p.supplier_invoice_id}`;
      docAmt = Number(inv?.total || inv?.amount || 0);
      attach = Boolean(inv?.image_key);
    } else if (p.cashflow_id) {
      origin = "Cashflow";
      docNum = cf?.reference || "";
      doc = `Egreso Cashflow #${p.cashflow_id}${docNum ? ` (ref. ${docNum})` : ""}`;
      docAmt = Number(cf?.amount || 0);
    }
    items.push({
      key: `OP:${p.id}`,
      kind: "OP",
      id: p.id,
      label: p.order_number || `OP #${p.id}`,
      origin,
      date: day(dt),
      pay_date: day(p.payment_date),
      amt: -Number(p.amount),
      chq,
      chqno: p.cheque_number,
      who: supplierName(s) || p.description || "",
      cuit: digits(s?.cuit),
      supplier_id: p.supplier_id,
      cat: "FACTURA",
      method: p.payment_method,
      bank: opBank,
      doc,
      doc_num: docNum,
      doc_amt: docAmt,
      attach,
      inv_id: p.supplier_invoice_id,
      cf_id: p.cashflow_id,
      movement_id: p.account_movement_id,
      created: day(p.created_at),
      description: p.description || "",
    });
  }

  for (const r of data.movements) {
    if (r.deleted_at) continue;
    const base = {
      kind: "MOV",
      id: r.id,
      key: `MOV:${r.id}`,
      label: `Mov. #${r.id}`,
      origin: "Movimiento",
      chq: false,
      chqno: null,
      cuit: "",
      supplier_id: r.supplier_id,
      method: r.payment_method || "—",
      doc: r.description || "",
      doc_num: "",
      doc_amt: Number(r.amount),
      attach: Boolean(r.image_key),
      created: day(r.created_at),
      description: r.description || "",
      movement_id: r.id,
      type: r.type,
    };
    if (r.bank_to === bank && r.bank !== bank) {
      items.push({
        ...base,
        date: day(r.date),
        pay_date: day(r.date),
        amt: Number(r.amount),
        who: "CUENTA PROPIA " + (r.description || ""),
        cat: "TRANSFERENCIA_CUENTAS_PROPIAS",
        bank,
      });
      continue;
    }
    const cat = r.expense_category || r.income_category || "";
    const pm = r.payment_method;
    if (["EFECTIVO", "NOTA DE CREDITO", "TARJETA DE CREDITO"].includes(pm)) continue;
    if (cat === "NOTA_CREDITO") continue;
    if (r.payment_pending) continue;
    if (!(r.bank === bank || (r.bank == null && bank === "GALICIA"))) continue;
    if ((cat === "FACTURA" && r.bank == null) || movWithOp.has(r.id)) continue;
    if (/SALDO INICIAL/i.test(r.description || "")) continue;
    const chq = Boolean(r.is_cheque);
    const dt =
      chq && r.cheque_due_date && r.type === "EGRESO" ? r.cheque_due_date : r.date;
    const s = suppliersById.get(r.supplier_id);
    const sg = r.type === "EGRESO" ? -1 : 1;
    items.push({
      ...base,
      date: day(dt),
      pay_date: day(r.date),
      amt: sg * Number(r.amount),
      chq,
      chqno: r.cheque_number,
      who: (r.supplier_id ? supplierName(s) + " " : "") + (r.description || ""),
      cuit: digits(s?.cuit),
      cat: cat || "SIN CATEGORIA",
      bank: r.bank || null,
      lowconf: r.bank == null,
    });
  }
  return items;
}

function isSystemFee(s) {
  if (s.cat === "GASTOS_BANCARIOS") return true;
  return (
    ["OTRO", "SIN CATEGORIA"].includes(s.cat) &&
    SYSTEM_FEE.test(String(s.who).trim()) &&
    !/VEP|ARCA|AFIP/i.test(s.who)
  );
}

// ---------------------------------------------------------------- matching rules

function inWindow(s, b) {
  const dd = daysBetween(s.date, b.date);
  return s.chq ? dd >= -6 && dd <= 45 : dd >= -10 && dd <= 10;
}

function cuitOk(b, s) {
  if (!b.cuit || !s.cuit) return null;
  return b.cuit === s.cuit;
}

function nameOk(b, s) {
  const sw = String(s.who).toUpperCase();
  if (b.desc.startsWith("TRANSF. AFIP")) {
    return (
      /VEP|ARCA|AFIP|SICORE|IVA|CARGAS|SINDICATO|IMPUEST/.test(sw) ||
      ["VEP", "IMPUESTOS"].includes(s.cat)
    );
  }
  if (b.desc.includes("CUENTA") && b.det.join(" ").toUpperCase().includes("PROPIA")) {
    return s.cat === "TRANSFERENCIA_CUENTAS_PROPIAS";
  }
  const bw = (b.who + " " + (b.det[0] || "")).toUpperCase();
  const stop = new Set(["BANCO", "SOCIEDAD", "ANONIMA", "SERV", "SEGUROS", "FACTURAS", "VARIOS"]);
  const toks = (bw.match(/[A-ZÑ]{4,}/g) || []).filter((t) => !stop.has(t));
  return toks.some((t) => sw.includes(t));
}

function chqInDesc(b, s) {
  if (!s.chqno) return false;
  const n = String(s.chqno).replace(/^0+/, "");
  if (!n) return false;
  return new RegExp(`\\b0*${escapeRe(n)}\\b`).test(b.desc);
}

function samePayee(a, b) {
  if (a.supplier_id && b.supplier_id) {
    if (a.supplier_id === b.supplier_id) return true;
    if (a.cuit && b.cuit) return a.cuit === b.cuit;
  }
  const na = norm(a.who);
  const nb = norm(b.who);
  return Boolean(na && nb) && (nb.includes(na.slice(0, 8)) || na.includes(nb.slice(0, 8)));
}

function sign(x) {
  return x < 0;
}

/** Score de "b es gemelo de a" (menor es mejor) o null si no lo es. */
function twinScore(a, t, matchedKeys) {
  if (sign(a.amt) !== sign(t.amt)) return null;
  const amtA = Math.abs(a.amt);
  const amtT = Math.abs(t.amt);
  const dd = Math.abs(daysBetween(a.date, t.date));
  if (a.chqno && t.chqno && a.chq && t.chq) {
    if (chqTail(a.chqno) !== chqTail(t.chqno)) return null;
    if (Math.abs(amtT - amtA) > Math.max(1, 0.01 * amtA) || dd > 60) return null;
    return [0, dd];
  }
  if (Math.abs(amtT - amtA) > 1.0 || dd > 20) return null;
  if (!(samePayee(a, t) || (a.kind === "MOV" && dd <= 3) || (t.kind === "MOV" && dd <= 3))) {
    return null;
  }
  return [matchedKeys.has(t.key) ? 0 : 1, dd];
}

function cmpScore(x, y) {
  return x[0] - y[0] || x[1] - y[1];
}

function keepPriority(r, matchedKeys) {
  const base = { Control: 3, Cashflow: 2, OP: 1 }[r.origin] || 0;
  return [base, matchedKeys.has(r.key) ? 1 : 0, r.attach ? 1 : 0, -toDays(r.created || "2100-01-01")];
}

function cmpPriorityDesc(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i];
  return 0;
}

function sameInvoiceNumber(a, b) {
  const nz = (r) =>
    r.doc_num ? r.doc_num.slice(0, 1).toUpperCase() + digits(r.doc_num).replace(/0/g, "") : null;
  return nz(a) && nz(a) === nz(b);
}

function classifyDuplicate(keep, drops) {
  const order = [
    "Mismo comprobante pagado dos veces",
    "Factura cargada dos veces",
    "Confirmar",
    "Cargado en Cashflow y en Control",
    "Movimiento suelto que repite una OP",
    "Movimiento cargado dos veces",
  ];
  const tipos = [];
  const notes = [];
  const dropMode = {};
  let confirm = false;
  for (const dr of drops) {
    if (keep.kind === "OP" && dr.kind === "OP") {
      const sameDoc =
        (keep.inv_id && keep.inv_id === dr.inv_id) || (keep.cf_id && keep.cf_id === dr.cf_id);
      if (
        keep.origin === "Control" &&
        dr.origin === "Control" &&
        sameInvoiceNumber(keep, dr) &&
        keep.supplier_id === dr.supplier_id &&
        keep.inv_id !== dr.inv_id
      ) {
        tipos.push("Factura cargada dos veces");
        dropMode[dr.key] = "op_and_invoice";
        notes.push(
          `La misma factura está cargada dos veces en Control (${keep.doc} y ${dr.doc}), cada una con su OP. Se da de baja ${dr.label} junto con su factura.`
        );
      } else if (sameDoc) {
        tipos.push("Mismo comprobante pagado dos veces");
        dropMode[dr.key] = "op";
        notes.push(
          `${dr.label} paga el mismo comprobante que ${keep.label} (${keep.doc}): la cuenta corriente muestra un pago de más. Se da de baja solo la OP.`
        );
      } else if (
        (keep.origin === "Control" && dr.origin === "Cashflow") ||
        (keep.origin === "Cashflow" && dr.origin === "Control")
      ) {
        const num = digits(keep.doc_num).slice(-8).replace(/^0+/, "");
        const ref = digits(dr.doc_num);
        const same =
          (num && ref.endsWith(num)) ||
          Math.abs(Math.abs(keep.doc_amt) - Math.abs(dr.doc_amt)) <=
            Math.max(1, 0.03 * Math.abs(keep.doc_amt || 1));
        if (same) {
          tipos.push("Cargado en Cashflow y en Control");
          dropMode[dr.key] = "op_and_cashflow";
          notes.push(
            `La compra está en Control (${keep.doc}) y en Cashflow (${dr.doc}), cada una con su OP. Se da de baja ${dr.label} junto con el egreso de Cashflow #${dr.cf_id}: si se borra solo la OP, el proveedor queda con una deuda que no existe.`
          );
        } else {
          tipos.push("Confirmar");
          confirm = true;
          notes.push(
            `${keep.label} (${keep.doc}) y ${dr.label} (${dr.doc}) pagan comprobantes distintos por el mismo importe y el banco muestra un solo pago. Confirmar si son dos facturas reales.`
          );
        }
      } else {
        tipos.push("Confirmar");
        confirm = true;
        notes.push(
          `${keep.label} (${keep.doc}) y ${dr.label} (${dr.doc}) pagan comprobantes distintos por el mismo importe y el banco muestra un solo pago. Confirmar si la factura está cargada dos veces o si se pagó por otro medio.`
        );
      }
    } else {
      tipos.push(keep.kind === "OP" ? "Movimiento suelto que repite una OP" : "Movimiento cargado dos veces");
      dropMode[dr.key] = dr.kind === "OP" ? "op" : "movement";
      const extra =
        dr.kind === "MOV" && dr.bank == null ? ' (no tiene banco: hoy suma en el saldo "sin asignar")' : "";
      notes.push(
        `${dr.label} es un registro cargado a mano que repite ${keep.label}${extra}. Pasarle a ${keep.label} lo que solo tenga ${dr.label} (descripción, adjunto) y darlo de baja.`
      );
    }
  }
  const tipo = tipos.length
    ? tipos.reduce((a, b) => (order.indexOf(b) < order.indexOf(a) ? b : a))
    : "Revisar";
  return { tipo, notes, confirm, dropMode };
}

// ---------------------------------------------------------------- engine

function reconcileBank(bank, statements, data, ctx, decisionsState) {
  const lines = statements.flatMap((st) => st.lines);
  const periods = statements.map((st) => [st.period_from, st.period_to]);
  const covered = (d) => periods.some(([f, t]) => d >= f && d <= t);
  const minFrom = periods.reduce((a, p) => (p[0] < a ? p[0] : a), "9999");
  const maxTo = periods.reduce((a, p) => (p[1] > a ? p[1] : a), "0000");

  let items = buildSystemItems(bank, data, ctx).filter(
    (s) => s.date >= addDays(minFrom, -60) && s.date <= addDays(maxTo, 10)
  );
  const sysFees = items.filter(isSystemFee);
  items = items.filter((s) => !isSystemFee(s));
  // Compras cargadas solo para el Libro IVA: su pago ya esta en otro registro.
  const bookOnly = new Set(
    decisionsState.decisions.filter((d) => d.action === "arca").flatMap((d) => d.record_keys || [])
  );
  items = items.filter((s) => !bookOnly.has(s.key));
  const itemsByKey = new Map(items.map((s) => [s.key, s]));

  const ops = lines.filter((b) => !b.fee);
  const fees = lines.filter((b) => b.fee);

  const ub = new Map(ops.map((b) => [b.key, b]));
  const us = new Map(items.map((s) => [s.key, s]));
  const matches = [];

  // Decisiones guardadas
  const pending = [];
  const ignored = [];
  for (const dec of decisionsState.decisions) {
    const decLines = (dec.line_keys || []).filter((k) => ub.has(k) || lines.some((l) => l.key === k));
    const decRecs = dec.record_keys || [];
    if (["link", "accept_diff", "fix", "create"].includes(dec.action) && decLines.length) {
      const bl = decLines.map((k) => ub.get(k)).filter(Boolean);
      const sl = decRecs.map((k) => us.get(k)).filter(Boolean);
      if (!bl.length) continue;
      // Si los registros vinculados ya no existen, la linea vuelve a la lista.
      if (decRecs.length && !sl.length) continue;
      bl.forEach((b) => ub.delete(b.key));
      sl.forEach((s) => us.delete(s.key));
      matches.push({ bank: bl, sys: sl, st: "linked", note: dec.note || "", decision_id: dec.id });
    } else if (dec.action === "ignore_line") {
      for (const k of decLines) {
        const b = ub.get(k) || lines.find((l) => l.key === k);
        if (b) {
          ub.delete(k);
          ignored.push({ decision: dec, line: b });
        }
      }
    } else if (dec.action === "pending") {
      for (const k of decRecs) {
        const s = us.get(k);
        if (s) {
          us.delete(k);
          pending.push({ decision: dec, record: s });
        }
      }
    }
  }

  // Paso 1: importe exacto
  let pairs = [];
  for (const b of ub.values()) {
    for (const s of us.values()) {
      if (Math.abs(s.amt - b.amt) < EPS && inWindow(s, b)) {
        const c = cuitOk(b, s);
        pairs.push([c ? 0 : c === null ? 1 : 2, Math.abs(daysBetween(s.date, b.date)), b.key, s.key]);
      }
    }
  }
  pairs.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  for (const [c, , bk, sk] of pairs) {
    if (!ub.has(bk) || !us.has(sk)) continue;
    const b = ub.get(bk);
    const s = us.get(sk);
    ub.delete(bk);
    us.delete(sk);
    if (c === 2) {
      matches.push({
        bank: [b],
        sys: [s],
        st: "prov",
        note: `Proveedor distinto: el banco pagó a ${b.who || "otro CUIT"} (CUIT ${b.cuit}) y el sistema lo imputa a ${s.who.slice(0, 40)} (CUIT ${s.cuit}).`,
      });
    } else {
      matches.push({ bank: [b], sys: [s], st: "ok", note: "" });
    }
  }

  // Paso 2: una linea del banco = varios registros
  for (const b of [...ub.values()].sort((x, y) => x.date.localeCompare(y.date))) {
    const cands = [...us.values()].filter((s) => sign(s.amt) === sign(b.amt) && inWindow(s, b));
    let cmb = null;
    const same = cands.filter((s) => b.cuit && s.cuit === b.cuit);
    if (same.length >= 2) cmb = findCombo(b.amt, same.slice(0, 12));
    if (!cmb) {
      const byq = [...us.values()].filter((s) => {
        const dd = daysBetween(s.date, b.date);
        return sign(s.amt) === sign(b.amt) && chqInDesc(b, s) && dd >= -10 && dd <= 90;
      });
      if (byq.length >= 2) cmb = findCombo(b.amt, byq.slice(0, 10));
    }
    if (!cmb) {
      const byn = cands.filter((s) => nameOk(b, s) && cuitOk(b, s) !== false);
      if (byn.length >= 2) cmb = findCombo(b.amt, byn.slice(0, 12));
    }
    if (!cmb) {
      const sd = cands.filter((s) => s.date === b.date).slice(0, 10);
      if (sd.length >= 2) cmb = findCombo(b.amt, sd, 3);
    }
    if (cmb) {
      ub.delete(b.key);
      cmb.forEach((s) => us.delete(s.key));
      const bad = cmb.filter((x) => cuitOk(b, x) === false);
      if (bad.length) {
        matches.push({
          bank: [b],
          sys: cmb,
          st: "prov",
          note: `Proveedor distinto: el banco pagó a ${b.who || "otro CUIT"} (CUIT ${b.cuit}) y el sistema lo imputa a ${[...new Set(bad.map((x) => x.who.slice(0, 30)))].join(", ")}.`,
        });
      } else {
        matches.push({ bank: [b], sys: cmb, st: "agrup", note: "" });
      }
    }
  }

  // Paso 3: un registro = varias lineas del banco
  for (const s of [...us.values()].sort((x, y) => x.date.localeCompare(y.date))) {
    const cands = [...ub.values()].filter(
      (b) =>
        sign(b.amt) === sign(s.amt) &&
        inWindow(s, b) &&
        ((s.cuit && b.cuit === s.cuit) ||
          (s.chq && b.desc.includes("CHEQ")) ||
          (cuitOk(b, s) !== false && nameOk(b, s)))
    );
    const found = findCombo(s.amt, cands.slice(0, 10), 3);
    if (found) {
      us.delete(s.key);
      found.forEach((b) => ub.delete(b.key));
      matches.push({ bank: found, sys: [s], st: "agrup", note: "" });
    }
  }

  // Paso 4: diferencias de importe
  pairs = [];
  for (const b of ub.values()) {
    for (const s of us.values()) {
      if (sign(s.amt) !== sign(b.amt)) continue;
      const dd = Math.abs(daysBetween(s.date, b.date));
      const diff = Math.abs(s.amt - b.amt);
      const rel = diff / Math.abs(b.amt);
      const chqOk = chqInDesc(b, s);
      const c = cuitOk(b, s);
      if (c === false) continue;
      const nm = c || chqOk || nameOk(b, s);
      if (!(inWindow(s, b) || (nm && dd <= 20) || (chqOk && dd <= 90))) continue;
      if ((nm && rel <= 0.15) || (diff <= 1.0 && inWindow(s, b))) {
        pairs.push([nm ? 0 : 1, rel, b.key, s.key]);
      }
    }
  }
  pairs.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  for (const [, , bk, sk] of pairs) {
    if (!ub.has(bk) || !us.has(sk)) continue;
    const b = ub.get(bk);
    const s = us.get(sk);
    ub.delete(bk);
    us.delete(sk);
    const d = Math.abs(b.amt) - Math.abs(s.amt);
    const verb = b.amt < 0 ? "debitó" : "acreditó";
    matches.push({
      bank: [b],
      sys: [s],
      st: Math.abs(d) <= 1.0 ? "cent" : "dif",
      note: `Diferencia de importe: el banco ${verb} ${ars(b.amt)} y el sistema tiene ${ars(s.amt)} (${ars(d)} ${d > 0 ? "más" : "menos"} en el banco).`,
    });
  }

  // Paso 5: mismo importe, fecha lejana
  pairs = [];
  for (const b of ub.values()) {
    for (const s of us.values()) {
      const dd = Math.abs(daysBetween(s.date, b.date));
      if (Math.abs(s.amt - b.amt) < EPS && dd <= 75) {
        const chqOk = s.chqno && b.desc.includes(String(s.chqno).replace(/^0+/, ""));
        if (cuitOk(b, s) || chqOk || Math.abs(b.amt) >= 100000) {
          pairs.push([cuitOk(b, s) || chqOk ? 0 : 1, dd, b.key, s.key]);
        }
      }
    }
  }
  pairs.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  for (const [, dd, bk, sk] of pairs) {
    if (!ub.has(bk) || !us.has(sk)) continue;
    const b = ub.get(bk);
    const s = us.get(sk);
    ub.delete(bk);
    us.delete(sk);
    matches.push({
      bank: [b],
      sys: [s],
      st: "fecha",
      note: `Fecha distinta: sistema ${ddmm(s.date)}, banco ${ddmm(b.date)} (${dd} días).`,
    });
  }

  // Paso 6: duplicados
  const matchedKeys = new Set();
  const bankBySys = new Map();
  for (const m of matches) {
    for (const s of m.sys) {
      matchedKeys.add(s.key);
      bankBySys.set(s.key, m.bank);
    }
  }
  const allSys = [...items];
  const parent = new Map();
  const find = (k) => {
    if (!parent.has(k)) parent.set(k, k);
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r);
    parent.set(k, r);
    return r;
  };
  const keptPairs = decisionsState.keepBoth;
  for (const s of [...us.values()].sort((x, y) => x.date.localeCompare(y.date))) {
    if (s.kind === "MOV" && s.cat === "TRANSFERENCIA_CUENTAS_PROPIAS") continue;
    let best = null;
    let bestScore = null;
    for (const t of allSys) {
      if (t.key === s.key) continue;
      if (keptPairs.has(`${s.key}|${t.key}`)) continue;
      if (pending.some((p) => p.record.key === t.key)) continue;
      const sc = twinScore(s, t, matchedKeys);
      if (sc && (!bestScore || cmpScore(sc, bestScore) < 0)) {
        best = t;
        bestScore = sc;
      }
    }
    if (best) parent.set(find(s.key), find(best.key));
  }
  const clusters = new Map();
  for (const k of parent.keys()) {
    const r = find(k);
    if (!clusters.has(r)) clusters.set(r, []);
    clusters.get(r).push(itemsByKey.get(k));
  }

  const issues = [];
  const inDup = new Set();
  for (const recs of clusters.values()) {
    if (recs.length < 2) continue;
    recs.sort((a, b) => cmpPriorityDesc(keepPriority(a, matchedKeys), keepPriority(b, matchedKeys)));
    const keep = recs[0];
    const drops = recs.slice(1);
    const { tipo, notes, confirm, dropMode } = classifyDuplicate(keep, drops);
    const amts = [...new Set(recs.map((r) => Math.round(Math.abs(r.amt) * 100) / 100))];
    if (amts.length > 1) {
      notes.push(`Importes distintos: ${amts.sort((a, b) => a - b).map(ars).join(" / ")}. El banco manda.`);
    }
    let bankLines = [];
    for (const r of recs) {
      if (bankBySys.has(r.key)) {
        bankLines = bankBySys.get(r.key);
        break;
      }
    }
    notes.push(
      bankLines.length
        ? `Banco: ${bankLines.map((b) => `${ddmm(b.date)} ${b.desc} ${ars(b.amt)}`).join(" + ")}. Un solo pago.`
        : "Banco: no se encontró el débito de ninguno de los registros en el período."
    );
    recs.forEach((r) => {
      inDup.add(r.key);
      us.delete(r.key);
    });
    const first = recs.reduce((a, r) => (r.date < a ? r.date : a), recs[0].date);
    if (!covered(first) && !bankLines.length) continue;
    issues.push({
      id: "DUP:" + recs.map((r) => r.key).sort().join(","),
      type: "duplicate",
      subtype: tipo,
      bank,
      month: month(first),
      date: first,
      amount: Math.abs(keep.amt),
      title: keep.who || keep.label,
      notes,
      keep: confirm ? null : keep.key,
      drop_mode: dropMode,
      records: recs,
      lines: bankLines,
    });
  }

  // Diferencias
  for (const m of matches) {
    if (["ok", "agrup", "linked"].includes(m.st)) continue;
    if (m.sys.some((s) => inDup.has(s.key))) continue;
    const b0 = m.bank[0];
    issues.push({
      id: "DIF:" + [...m.bank.map((b) => b.key), ...m.sys.map((s) => s.key)].join(","),
      type: "difference",
      subtype: m.st,
      bank,
      month: month(b0.date),
      date: b0.date,
      amount: Math.abs(b0.amt),
      title: m.sys[0]?.who || b0.who || b0.desc,
      notes: [m.note],
      records: m.sys,
      lines: m.bank,
      bank_total: m.bank.reduce((a, b) => a + b.amt, 0),
      system_total: m.sys.reduce((a, s) => a + s.amt, 0),
    });
  }

  // Banco sin sistema
  for (const b of ub.values()) {
    issues.push({
      id: "BANK:" + b.key,
      type: "bank_only",
      bank,
      month: month(b.date),
      date: b.date,
      amount: Math.abs(b.amt),
      title: b.who || b.desc,
      notes: [],
      records: [],
      lines: [b],
      suggestions: suggestRecords(b, [...us.values()]),
    });
  }

  // Sistema sin banco
  for (const s of us.values()) {
    if (!covered(s.date)) continue;
    issues.push({
      id: "SYS:" + s.key,
      type: "system_only",
      bank,
      month: month(s.date),
      date: s.date,
      amount: Math.abs(s.amt),
      title: s.who || s.label,
      notes: s.lowconf ? ["El movimiento no tiene banco asignado."] : [],
      records: [s],
      lines: [],
      suggestions: suggestLines(s, [...ub.values()]),
    });
  }

  // Gastos bancarios por mes
  const feeByMonth = new Map();
  const add = (m, k, v) => {
    if (!feeByMonth.has(m)) feeByMonth.set(m, { bank: 0, system: 0, lines: [], records: [] });
    feeByMonth.get(m)[k] += v;
  };
  for (const b of fees) {
    add(month(b.date), "bank", b.amt);
    feeByMonth.get(month(b.date)).lines.push(b);
  }
  for (const s of sysFees) {
    if (!covered(s.date)) continue;
    add(month(s.date), "system", s.amt);
    feeByMonth.get(month(s.date)).records.push(s);
  }
  for (const [m, v] of feeByMonth) {
    const diff = v.bank - v.system;
    if (Math.abs(diff) <= 1) continue;
    const linesOfMonth = v.lines;
    const lastDate = linesOfMonth.reduce((a, b) => (b.date > a ? b.date : a), `${m}-01`);
    issues.push({
      id: `FEE:${bank}:${m}`,
      type: "fees",
      bank,
      month: m,
      date: lastDate,
      amount: Math.abs(diff),
      title: "Gastos bancarios del mes",
      notes: [
        `Banco ${ars(v.bank)} (${linesOfMonth.length} líneas) y sistema ${ars(v.system)}. Falta cargar ${diff < 0 ? "" : "un ingreso de "}${ars(diff)}.`,
      ],
      fee_bank: v.bank,
      fee_system: v.system,
      fee_diff: diff,
      records: v.records,
      lines: [],
      fee_lines: linesOfMonth.length,
    });
  }

  // Resumen por mes
  const summary = new Map();
  const sm = (m) => {
    if (!summary.has(m)) {
      summary.set(m, { bank, month: m, lines: 0, ok: 0, issues: 0, by_type: {} });
    }
    return summary.get(m);
  };
  for (const b of ops) sm(month(b.date)).lines += 1;
  for (const mt of matches) {
    if (["ok", "agrup", "linked"].includes(mt.st)) sm(month(mt.bank[0].date)).ok += mt.bank.length;
  }
  for (const i of issues) {
    const x = sm(i.month);
    x.issues += 1;
    x.by_type[i.type] = (x.by_type[i.type] || 0) + 1;
  }

  return {
    issues,
    summary: [...summary.values()],
    pending: pending.map((p) => ({ decision: summarizeDecision(p.decision), record: p.record })),
    ignored: ignored.map((p) => ({ decision: summarizeDecision(p.decision), line: p.line })),
    itemsByKey,
  };
}

/** Registros sin banco que podrian corresponder a una linea del banco. */
function suggestRecords(b, pool) {
  return pool
    .filter((s) => sign(s.amt) === sign(b.amt) && Math.abs(daysBetween(s.date, b.date)) <= 60)
    .map((s) => {
      const rel = Math.abs(s.amt - b.amt) / Math.abs(b.amt || 1);
      const c = cuitOk(b, s);
      const score = (c ? 0 : c === false ? 3 : nameOk(b, s) ? 1 : 2) + rel * 5 +
        Math.abs(daysBetween(s.date, b.date)) / 30;
      return { s, score, rel, c };
    })
    .filter((x) => x.rel <= 0.25 || x.c || nameOk(b, x.s))
    .sort((x, y) => x.score - y.score)
    .slice(0, 5)
    .map((x) => x.s.key);
}

/** Lineas del banco sin registro que podrian corresponder a un registro. */
function suggestLines(s, pool) {
  return pool
    .filter((b) => sign(s.amt) === sign(b.amt) && Math.abs(daysBetween(s.date, b.date)) <= 60)
    .map((b) => {
      const rel = Math.abs(s.amt - b.amt) / Math.abs(b.amt || 1);
      const c = cuitOk(b, s);
      const score = (c ? 0 : c === false ? 3 : nameOk(b, s) ? 1 : 2) + rel * 5 +
        Math.abs(daysBetween(s.date, b.date)) / 30;
      return { b, score, rel, c };
    })
    .filter((x) => x.rel <= 0.25 || x.c || nameOk(x.b, s))
    .sort((x, y) => x.score - y.score)
    .slice(0, 5)
    .map((x) => x.b.key);
}

function summarizeDecision(d) {
  return {
    id: d.id,
    action: d.action,
    note: d.note,
    username: d.username,
    created_at: d.created_at,
    line_keys: d.line_keys,
    record_keys: d.record_keys,
  };
}

function buildContext(data) {
  return {
    suppliersById: new Map(data.suppliers.map((s) => [s.id, s])),
    invoicesById: new Map(data.invoices.map((i) => [i.id, i])),
    cashflowById: new Map(data.cashflow.map((c) => [c.id, c])),
  };
}

function buildDecisionsState(decisions) {
  const keepBoth = new Set();
  for (const d of decisions) {
    if (d.action !== "keep_both") continue;
    const ks = d.record_keys || [];
    for (const a of ks) for (const b of ks) if (a !== b) keepBoth.add(`${a}|${b}`);
  }
  return { decisions, keepBoth };
}

/** Corre la conciliacion de todos los bancos con extracto. */
async function runReconciliation() {
  const statements = loadStatements();
  const data = await loadSystemData();
  const ctx = buildContext(data);
  const state = buildDecisionsState(data.decisions);
  const banks = [...new Set(statements.map((s) => s.bank))];

  const out = { issues: [], summary: [], pending: [], ignored: [], records: {}, lines: {} };
  const recordsByKey = new Map();
  for (const bank of banks) {
    const r = reconcileBank(
      bank,
      statements.filter((s) => s.bank === bank),
      data,
      ctx,
      state
    );
    out.issues.push(...r.issues);
    out.summary.push(...r.summary);
    out.pending.push(...r.pending);
    out.ignored.push(...r.ignored);
    for (const [k, v] of r.itemsByKey) recordsByKey.set(k, v);
  }

  // Lo que las sugerencias referencian viaja aparte para no repetirlo.
  const lineMap = statementLineByKey();
  for (const i of out.issues) {
    for (const k of i.suggestions || []) {
      if (k.startsWith("OP:") || k.startsWith("MOV:")) out.records[k] = recordsByKey.get(k);
      else out.lines[k] = lineMap.get(k);
    }
  }

  out.issues.sort((a, b) => a.date.localeCompare(b.date) || a.bank.localeCompare(b.bank));
  out.summary.sort((a, b) => a.month.localeCompare(b.month) || a.bank.localeCompare(b.bank));
  out.statements = statements.map(({ lines, ...st }) => ({ ...st, lines: lines.length }));
  out.decisions = data.decisions
    .slice()
    .reverse()
    .slice(0, 200)
    .map((d) => summarizeDecision(d));
  out.decisions_enabled = await decisionsTableExists();
  out.generated_at = new Date().toISOString();
  return out;
}

async function decisionsTableExists() {
  const { error } = await supabase.from(DECISIONS_TABLE).select("id").limit(1);
  return !error;
}

module.exports = {
  DECISIONS_TABLE,
  loadStatements,
  statementLineByKey,
  runReconciliation,
  fetchAll,
  digits,
};
