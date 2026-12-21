// Copia a public/ los modelos de @vladmandic/human que usa el fichaje facial,
// así se sirven desde el propio sitio (sin CDN). No se commitean: se copian
// antes de start y de build.
const fs = require("fs");
const path = require("path");

const MODELS = ["blazeface", "facemesh", "faceres", "antispoof", "liveness"];
const from = path.join(__dirname, "..", "node_modules", "@vladmandic", "human", "models");
const to = path.join(__dirname, "..", "public", "human-models");

if (!fs.existsSync(from)) {
  console.warn("[human-models] @vladmandic/human no está instalado; no se copian modelos");
  process.exit(0);
}
fs.mkdirSync(to, { recursive: true });
MODELS.forEach((name) => {
  ["json", "bin"].forEach((ext) => {
    fs.copyFileSync(path.join(from, `${name}.${ext}`), path.join(to, `${name}.${ext}`));
  });
});
console.log(`[human-models] ${MODELS.length} modelos copiados a public/human-models`);
