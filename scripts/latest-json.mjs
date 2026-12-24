// Escreve latest.json, o ficheiro que a app de Windows lê para saber se há uma versão nova
// (plugin updater do Tauri). Corre no GitHub Actions, numa release, depois de compilar.
//   node scripts/latest-json.mjs <instalador.exe.sig> <etiqueta, ex.: v1.1.0>
import { readFileSync, writeFileSync } from "node:fs";

const [sig, etiqueta] = process.argv.slice(2);
const versao = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
const repo = process.env.GITHUB_REPOSITORY || "VascoCMH/FutTrack";
const dados = {
  version: versao,
  notes: `FutTrack ${versao}`,
  pub_date: new Date().toISOString(),
  platforms: {
    "windows-x86_64": {
      signature: readFileSync(sig, "utf8").trim(),
      url: `https://github.com/${repo}/releases/download/${etiqueta}/FutTrack-instalar.exe`,
    },
  },
};
writeFileSync("latest.json", JSON.stringify(dados, null, 2));
console.log(`latest.json: versão ${versao}`);
