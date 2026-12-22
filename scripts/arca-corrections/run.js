#!/usr/bin/env node
"use strict";

/**
 * Correcciones contra ARCA (plan.json) sobre la base de controllers/db.js.
 *
 *   node scripts/arca-corrections/run.js check --out <carpeta>
 *   node scripts/arca-corrections/run.js apply --confirm --out <carpeta>
 *   node scripts/arca-corrections/run.js undo  --confirm --out <carpeta>
 *
 * --plan plan-2.json elige otro plan (por defecto, plan.json).
 * <carpeta> tiene el backup: metrics.js, before.json y after.json (ensayo).
 * `apply` no escribe nada si la base no coincide con la que se ensayo.
 */

const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..", "..");
const supabase = require(path.join(ROOT, "controllers", "db.js"));
const { applyCorrections, undoCorrections } = require(path.join(ROOT, "services", "arcaCorrections.js"));

const args = process.argv.slice(2);
const OUT = args.includes("--out") ? path.resolve(args[args.indexOf("--out") + 1]) : null;
const PLAN = require(path.resolve(__dirname, args.includes("--plan") ? args[args.indexOf("--plan") + 1] : "plan.json"));
const USER = { id: null, username: "correccion-arca" };
const KEYS = ["suppliers", "iva_compras", "iva_ventas", "bank_balance_now", "cheques", "pending_invoices", "counts"];
const read = (f) => JSON.parse(fs.readFileSync(path.join(OUT, f), "utf8"));
const issues = (m) => JSON.stringify(m.recon.issues.map((i) => `${i.type}:${i.date}:${i.amount}`).sort());

async function compare(expectedFile, saveAs) {
  const got = await require(path.join(OUT, "metrics.js")).measure(supabase);
  fs.writeFileSync(path.join(OUT, saveAs), JSON.stringify(got));
  const exp = read(expectedFile);
  const diff = KEYS.filter((k) => JSON.stringify(got[k]) !== JSON.stringify(exp[k]));
  if (issues(got) !== issues(exp)) diff.push("conciliación");
  console.log(diff.length ? `DISTINTO de ${expectedFile}: ${diff.join(", ")}` : `Igual a ${expectedFile}`);
  return diff.length === 0;
}

async function main() {
  const cmd = args[0];
  if (!OUT) throw new Error("Falta --out <carpeta>");
  if (cmd === "check") return compare("before.json", "check_prod.json");
  if (!args.includes("--confirm")) throw new Error("Falta --confirm");
  if (cmd === "apply") {
    if (!(await compare("before.json", "before_prod.json"))) {
      throw new Error("La base cambió desde el ensayo. No se aplica nada: repetir el ensayo.");
    }
    const r = await applyCorrections(PLAN, { user: USER, onProgress: (s) => console.log("  listo:", s) });
    fs.writeFileSync(path.join(OUT, "apply.json"), JSON.stringify(r, null, 1));
    console.log(r.ok, "errores:", r.errores.length);
    r.errores.slice(0, 10).forEach((e) => console.log("  ", e.paso, e.error));
    return compare("after.json", "after_prod.json");
  }
  if (cmd === "undo") {
    console.log(await undoCorrections(PLAN.nota));
    return compare("before.json", "undo_prod.json");
  }
  throw new Error("Comando: check | apply | undo");
}

main().catch((e) => {
  console.error("ERROR:", e.message);
  process.exit(1);
});
