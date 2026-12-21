#!/usr/bin/env node
"use strict";

/**
 * Aplica en la base configurada en controllers/db.js:
 *   1. la baja de los duplicados ya decididos (duplicados_decididos.json),
 *      con las mismas acciones del modulo de conciliacion;
 *   2. la migracion de Cashflow (services/cashflowMigration): egresos a Control,
 *      ventas a Facturas Ventas y notas de credito de proveedores a Control.
 *
 * Todo queda en bank_reconciliation_decisions con la copia previa de cada fila.
 *
 * Uso:
 *   node scripts/cashflow-migration/run.js plan
 *   node scripts/cashflow-migration/run.js apply --confirm --out <carpeta>
 *   node scripts/cashflow-migration/run.js undo --confirm --out <carpeta>
 *
 * `apply` se frena antes de escribir si lo que encuentra no coincide con lo
 * ensayado (76 bajas, 525 facturas, 11 compensaciones, 60 ventas, 5 notas de
 * credito). Requiere haber corrido database/add_deliveries_document_type.sql.
 * `--out` es la carpeta del backup, con metrics.js y las metricas esperadas.
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
const supabase = require(path.join(ROOT, "controllers", "db.js"));
const R = require(path.join(ROOT, "services", "bankReconciliation.js"));
const A = require(path.join(ROOT, "services", "bankReconciliationActions.js"));
const M = require(path.join(ROOT, "services", "cashflowMigration.js"));

const NOTE_PREFIX = "Migración Cashflow · punto 1";
const EXPECTED = { drops: 76, invoices: 525, compensations: 11, sales: 60, credit_notes: 5 };
const USER = { id: null, username: "migracion-cashflow" };

const args = process.argv.slice(2);
const cmd = args[0];
const confirm = args.includes("--confirm");
const outIdx = args.indexOf("--out");
const OUT = outIdx >= 0 ? args[outIdx + 1] : null;

function log(...x) {
  console.log(new Date().toISOString().slice(11, 19), ...x);
}

async function planPoint1() {
  const decided = JSON.parse(fs.readFileSync(path.join(__dirname, "duplicados_decididos.json"), "utf8"));
  const bySet = new Map(decided.map((d) => [d.records.slice().sort().join("|"), d]));
  const rc = await R.runReconciliation();
  const actions = [];
  const missing = new Set(bySet.keys());
  for (const i of rc.issues.filter((x) => x.type === "duplicate")) {
    const k = i.records.map((r) => r.label).sort().join("|");
    const d = bySet.get(k);
    if (!d) continue;
    missing.delete(k);
    const keep = i.records.find((r) => r.label === d.keep);
    const drops = i.records.filter((r) => r.key !== keep.key);
    const modes = {};
    for (const r of drops) {
      modes[r.key] =
        i.drop_mode?.[r.key] ||
        (d.tipo === "Factura cargada dos veces"
          ? "op_and_invoice"
          : r.kind === "MOV"
            ? "movement"
            : r.origin === "Cashflow"
              ? "op_and_cashflow"
              : "op");
    }
    actions.push({ issue: i, keep, drops, modes, tipo: d.tipo });
  }
  return { actions, missing: [...missing] };
}

async function measureTo(file) {
  if (!OUT) return null;
  const { measure } = require(path.join(OUT, "metrics.js"));
  const m = await measure(supabase);
  fs.writeFileSync(path.join(OUT, file), JSON.stringify(m, null, 1));
  return m;
}

function compare(label, got, expected) {
  if (!expected) return;
  const issues = (m) => {
    const c = {};
    m.recon.issues.forEach((i) => (c[i.type] = (c[i.type] || 0) + 1));
    return JSON.stringify(c, Object.keys(c).sort());
  };
  const checks = [
    ["conciliación", issues(got), issues(expected)],
    ["proveedores", JSON.stringify(got.suppliers), JSON.stringify(expected.suppliers)],
    ["Libro IVA Compras", JSON.stringify(got.iva_compras), JSON.stringify(expected.iva_compras)],
    ["Libro IVA Ventas", JSON.stringify(got.iva_ventas), JSON.stringify(expected.iva_ventas)],
    ["saldos de bancos", JSON.stringify(got.bank_balance_now), JSON.stringify(expected.bank_balance_now)],
    ["cheques", JSON.stringify(got.cheques), JSON.stringify(expected.cheques)],
    ["facturas pendientes", JSON.stringify(got.pending_invoices), JSON.stringify(expected.pending_invoices)],
  ];
  log(`Comparación con ${label}:`);
  for (const [name, a, b] of checks) log(`  ${a === b ? "igual    " : "DISTINTO "} ${name}`);
}

async function main() {
  if (cmd === "plan") {
    const p1 = await planPoint1();
    const plan = await M.planMigration();
    log(`Punto 1: ${p1.actions.length} duplicados a dar de baja (esperado ${EXPECTED.drops}).`);
    if (p1.missing.length) log("  No encontrados:", p1.missing);
    const income = await M.planIncomeMigration();
    log(`Migración de egresos: ${plan.invoices.length} facturas, ${plan.compensations.length} compensaciones, ${plan.skipped.length} afuera.`);
    log(`Migración de ingresos: ${income.sales.length} ventas, ${income.creditNotes.length} notas de crédito de proveedores, ${income.skipped.length} afuera.`);
    const { error: colErr } = await supabase.from("deliveries").select("document_type").limit(1);
    log(colErr ? "  FALTA correr database/add_deliveries_document_type.sql" : "  Columna deliveries.document_type: ok");
    log("  (las cifras de migración se calculan antes del punto 1: incluyen las OPs de Cashflow que el punto 1 da de baja)");
    return;
  }

  if (cmd === "apply") {
    if (!confirm || !OUT) throw new Error("Falta --confirm o --out <carpeta del backup>");
    const p1 = await planPoint1();
    if (p1.actions.length !== EXPECTED.drops || p1.missing.length) {
      throw new Error(`Punto 1: se esperaban ${EXPECTED.drops} duplicados y hay ${p1.actions.length} (faltan ${p1.missing.length}). No se aplica nada.`);
    }
    const { error: colErr } = await supabase.from("deliveries").select("document_type").limit(1);
    if (colErr) throw new Error("Falta correr database/add_deliveries_document_type.sql en Supabase. No se aplica nada.");
    const before = await measureTo("metrics_before_prod.json");
    compare("lo medido en el backup", before, JSON.parse(fs.readFileSync(path.join(OUT, "metrics_before_expected.json"), "utf8")));

    log("Punto 1: dando de baja duplicados…");
    const done = [];
    for (const a of p1.actions) {
      const r = await A.runAction(
        {
          action: "drop",
          bank: a.issue.bank,
          record_keys: a.drops.map((d) => d.key),
          line_keys: a.issue.lines.map((l) => l.key),
          modes: a.modes,
          note: `${NOTE_PREFIX}: ${a.tipo}. Queda ${a.keep.label}.`,
        },
        USER
      );
      done.push({ decision: r.decision.id, keep: a.keep.label, drops: a.drops.map((d) => d.label), message: r.message });
    }
    fs.writeFileSync(path.join(OUT, "apply_point1.json"), JSON.stringify(done, null, 1));
    log(`Punto 1: ${done.length} bajas.`);

    const plan = await M.planMigration();
    const income = await M.planIncomeMigration();
    if (
      plan.invoices.length !== EXPECTED.invoices ||
      plan.compensations.length !== EXPECTED.compensations ||
      plan.skipped.length ||
      income.sales.length !== EXPECTED.sales ||
      income.creditNotes.length !== EXPECTED.credit_notes ||
      income.skipped.length
    ) {
      throw new Error(`Migración: plan distinto al ensayo (${plan.invoices.length} facturas, ${plan.compensations.length} compensaciones, ${income.sales.length} ventas, ${income.creditNotes.length} notas de crédito). Se aplicó solo el punto 1; se puede deshacer con "undo".`);
    }
    log("Migración: pasando Cashflow a Control…");
    const mig = await M.runMigration({ user: USER, onProgress: (i, n) => log(`  ${i}/${n}`) });
    fs.writeFileSync(path.join(OUT, "apply_migration.json"), JSON.stringify(mig, null, 1));
    log(`Migración: ${mig.migrated} facturas, ${mig.compensations} compensaciones, ${mig.sales} ventas, ${mig.credit_notes} notas de crédito, ${mig.failed.length} con error.`);
    if (mig.failed.length) log(mig.failed);

    const after = await measureTo("metrics_after_prod.json");
    compare("el ensayo", after, JSON.parse(fs.readFileSync(path.join(OUT, "metrics_after_expected.json"), "utf8")));
    return;
  }

  // Reanuda la migracion de egresos cuando el punto 1 y los ingresos ya se
  // aplicaron (primera corrida del 21/12, que fallo solo en los egresos).
  if (cmd === "apply-egresos") {
    if (!confirm || !OUT) throw new Error("Falta --confirm o --out <carpeta del backup>");
    const plan = await M.planMigration();
    const income = await M.planIncomeMigration();
    if (
      plan.invoices.length !== EXPECTED.invoices ||
      plan.compensations.length !== EXPECTED.compensations ||
      plan.skipped.length ||
      income.sales.length ||
      income.creditNotes.length
    ) {
      throw new Error(`Plan distinto al esperado (${plan.invoices.length} facturas, ${plan.compensations.length} compensaciones, ${income.sales.length} ventas pendientes). No se aplica nada.`);
    }
    log("Migración: pasando los egresos de Cashflow a Control…");
    const mig = await M.runMigration({ user: USER, onProgress: (i, n) => log(`  ${i}/${n}`) });
    fs.writeFileSync(path.join(OUT, "apply_migration_egresos.json"), JSON.stringify(mig, null, 1));
    log(`Migración: ${mig.migrated} facturas, ${mig.compensations} compensaciones, ${mig.failed.length} con error.`);
    if (mig.failed.length) log(mig.failed.slice(0, 5));
    const after = await measureTo("metrics_after_prod.json");
    compare("el ensayo", after, JSON.parse(fs.readFileSync(path.join(OUT, "metrics_after_expected.json"), "utf8")));
    return;
  }

  if (cmd === "undo") {
    if (!confirm || !OUT) throw new Error("Falta --confirm o --out <carpeta del backup>");
    log("Deshaciendo la migración…");
    const u = await M.undoMigration();
    log(`  ${u.undone} migraciones deshechas.`);
    const { data, error } = await supabase
      .from("bank_reconciliation_decisions")
      .select("id, note")
      .eq("action", "drop")
      .is("undone_at", null)
      .like("note", `${NOTE_PREFIX}%`)
      .order("id", { ascending: false });
    if (error) throw error;
    for (const d of data || []) await A.undoDecision(d.id);
    log(`  ${(data || []).length} bajas del punto 1 deshechas.`);
    const back = await measureTo("metrics_after_undo_prod.json");
    compare("antes de aplicar", back, JSON.parse(fs.readFileSync(path.join(OUT, "metrics_before_expected.json"), "utf8")));
    return;
  }

  throw new Error("Comando: plan | apply | apply-egresos | undo");
}

main().catch((e) => {
  console.error("ERROR:", e.message);
  process.exit(1);
});
