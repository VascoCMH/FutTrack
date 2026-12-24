// Copia os ficheiros da app (os mesmos que o browser usa) para dist/, que é o que as apps de
// Windows (Tauri) e de Android (Capacitor) levam lá dentro.
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(raiz, "dist");
const FICHEIROS = ["index.html", "manifest.webmanifest", "css", "js", "vendor", "icons"];

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);
for (const f of FICHEIROS) cpSync(join(raiz, f), join(dist, f), { recursive: true });
// A versão que a app mostra (e com que compara as atualizações) é a do package.json.
const versao = JSON.parse(readFileSync(join(raiz, "package.json"), "utf8")).version;
const fVersao = join(dist, "js", "versao.js");
writeFileSync(fVersao, readFileSync(fVersao, "utf8").replace(/VERSAO = "[^"]*"/, `VERSAO = "${versao}"`));
console.log(`Ficheiros da app copiados para dist/ (versão ${versao})`);
