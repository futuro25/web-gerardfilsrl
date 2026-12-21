/**
 * Renglones del Libro IVA Digital (ARCA, RG 4597) a partir de los comprobantes
 * que arma el back (services/fiscalBooksData).
 *
 * Largos fijos por renglon:
 *   Compras comprobantes 325 · Compras alicuotas 84
 *   Ventas comprobantes 266  · Ventas alicuotas 62
 *
 * Cada campo se recorta o rellena a su largo: un nombre de mas de 30
 * caracteres no puede correr el resto del renglon.
 */

export const LINE_LENGTH = {
  comprasCbte: 325,
  comprasAlicuotas: 84,
  ventasCbte: 266,
  ventasAlicuotas: 62,
};

const NC_CODES = { A: "003", B: "008", C: "013" };
const FC_CODES = { A: "001", B: "006", C: "011", M: "051", X: "099", T: "081" };

export function tipoComprobante(item) {
  const letter = String(item?.letter || item?.reference || "").trim().charAt(0).toUpperCase();
  if (item?.document_type === "NC") return NC_CODES[letter] || "000";
  return FC_CODES[letter] || "000";
}

function isLetterC(item) {
  return ["011", "013"].includes(tipoComprobante(item));
}

export function amount(value, length = 15) {
  const cents = Math.round(Math.abs(Number(value) || 0) * 100);
  return String(cents).padStart(length, "0").slice(-length);
}

export function num(value, length) {
  return String(value ?? "").replace(/\D/g, "").padStart(length, "0").slice(-length);
}

export function text(value, length) {
  const clean = String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, " ");
  return clean.padEnd(length, " ").slice(0, length);
}

export function date(value) {
  const s = String(value || "").slice(0, 10).replace(/-/g, "");
  return /^\d{8}$/.test(s) ? s : "00000000";
}

function taxAmount(item, re) {
  return (item?.taxes || [])
    .filter((t) => re.test(String(t.name || "")))
    .reduce((acc, t) => acc + Math.abs(Number(t.amount) || 0), 0);
}

/** IVA discriminado (sin percepciones). */
export function ivaAmount(item) {
  return taxAmount(item, /^IVA$/i);
}

function pointOfSale(item) {
  return num(item?.pto_vta || String(item?.reference || "").slice(1, 5), 5);
}

function voucherNumber(item) {
  return num(item?.numero || String(item?.reference || "").slice(6), 20);
}

function netoGravado(item, iva) {
  if (item?.net_amount != null) return Math.abs(Number(item.net_amount) || 0);
  const total = Math.abs(Number(item?.total ?? item?.amount) || 0);
  return Math.max(total - iva, 0);
}

export function alicuotaCode(neto, iva) {
  if (!neto) return "0003";
  const rate = iva / neto;
  if (Math.abs(rate - 0.105) < 0.005) return "0004";
  if (Math.abs(rate - 0.21) < 0.005) return "0005";
  if (Math.abs(rate - 0.27) < 0.005) return "0006";
  if (Math.abs(rate - 0.05) < 0.005) return "0008";
  if (Math.abs(rate - 0.025) < 0.005) return "0009";
  return "0005";
}

function supplierCuit(item) {
  return String(item?.supplier?.cuit || "").replace(/\D/g, "");
}

function clientDoc(item) {
  const c = item?.client || {};
  const cuit = String(c.cuit || "").replace(/\D/g, "");
  if (cuit.length === 11) return { code: "80", number: cuit };
  const dni = String(c.document_number || "").replace(/\D/g, "");
  if (String(c.document_type || "").toUpperCase() === "DNI" && dni) return { code: "96", number: dni };
  return { code: "99", number: "0" };
}

// ---------------------------------------------------------------- compras

export function comprasCbteLine(item) {
  const iva = ivaAmount(item);
  const percIva = taxAmount(item, /PERC.*IVA|IVA.*PERC/i);
  const percIibb = taxAmount(item, /PERC.*(IIBB|BRUTOS)/i);
  const otros = taxAmount(item, /OTROS TRIBUTOS|IMP.*INTERNOS|GANANCIAS/i);
  const c = isLetterC(item);
  return [
    date(item.date),
    tipoComprobante(item),
    pointOfSale(item),
    voucherNumber(item),
    text("", 16),
    "80",
    num(supplierCuit(item), 20),
    text(item?.supplier?.name, 30),
    amount(item.total ?? item.amount),
    amount(0),
    amount(0),
    amount(percIva),
    amount(0),
    amount(percIibb),
    amount(0),
    amount(0),
    "PES",
    "0001000000",
    c || !iva ? "0" : "1",
    "0",
    amount(c ? 0 : iva),
    amount(otros),
    num("", 11),
    text("", 30),
    amount(0),
  ].join("");
}

export function comprasAlicuotaLines(item) {
  const iva = ivaAmount(item);
  if (!iva || isLetterC(item)) return [];
  const neto = netoGravado(item, iva);
  return [
    [
      tipoComprobante(item),
      pointOfSale(item),
      voucherNumber(item),
      "80",
      num(supplierCuit(item), 20),
      amount(neto),
      alicuotaCode(neto, iva),
      amount(iva),
    ].join(""),
  ];
}

// ---------------------------------------------------------------- ventas

export function ventasCbteLine(item) {
  const iva = ivaAmount(item);
  const percIva = taxAmount(item, /PERC.*IVA|IVA.*PERC/i);
  const percIibb = taxAmount(item, /PERC.*(IIBB|BRUTOS)/i);
  const otros = taxAmount(item, /OTROS TRIBUTOS|IMP.*INTERNOS|GANANCIAS/i);
  const doc = clientDoc(item);
  const c = isLetterC(item);
  const nro = voucherNumber(item);
  return [
    date(item.date),
    tipoComprobante(item),
    pointOfSale(item),
    nro,
    nro,
    doc.code,
    num(doc.number, 20),
    text(item?.client?.name, 30),
    amount(item.total ?? item.amount),
    amount(0),
    amount(0),
    amount(0),
    amount(percIva),
    amount(percIibb),
    amount(0),
    amount(0),
    "PES",
    "0001000000",
    c ? "0" : "1",
    "0",
    amount(otros),
    "00000000",
  ].join("");
}

export function ventasAlicuotaLines(item) {
  if (isLetterC(item)) return [];
  const iva = ivaAmount(item);
  const neto = netoGravado(item, iva);
  return [
    [
      tipoComprobante(item),
      pointOfSale(item),
      voucherNumber(item),
      amount(neto),
      iva ? alicuotaCode(neto, iva) : "0003",
      amount(iva),
    ].join(""),
  ];
}

// ---------------------------------------------------------------- control

/**
 * Lo que impide informar bien un comprobante. Se muestra antes de bajar el
 * archivo para corregirlo en el sistema, no se "arregla" en el archivo.
 */
export function voucherProblems(item, book) {
  const problems = [];
  if (item.reference_valid === false) problems.push("número de comprobante incompleto");
  if (tipoComprobante(item) === "000") problems.push("letra de comprobante desconocida");
  const iva = ivaAmount(item);
  const letter = tipoComprobante(item);
  if (["001", "003"].includes(letter) && !iva) problems.push("factura A sin IVA cargado");
  if (book === "compras" && supplierCuit(item).length !== 11) problems.push("proveedor sin CUIT válido");
  const total = Math.abs(Number(item.total ?? item.amount) || 0);
  if (item.net_amount != null && Math.abs(Number(item.net_amount)) > total + 1) {
    problems.push("neto mayor al total");
  }
  if (book === "ventas" && ["001", "003"].includes(letter) && clientDoc(item).code !== "80") {
    problems.push("factura A a cliente sin CUIT");
  }
  return problems;
}
