// Cria as duas chaves que assinam as apps, NO TEU COMPUTADOR (nunca as ponhas no git nem as envies a ninguém):
//   - a do Android (futtrack-android.p12): sem ser sempre a mesma, o Android não instala uma versão
//     nova por cima da antiga;
//   - a das atualizações do Windows (tauri.key): a app só instala atualizações assinadas com ela.
//
// Uso (na pasta do projeto, depois de "npm ci"):   npm run chaves
// As chaves ficam na pasta FutTrack-chaves, na tua pasta pessoal (fora do projeto), com um
// LEIA-ME.txt a dizer o que pôr em cada segredo do GitHub. Guarda uma cópia dessa pasta num sítio
// seguro: se perderes a chave do Android, as apps instaladas deixam de poder ser atualizadas.
import { mkdirSync, existsSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import forge from "node-forge";

const pasta = join(homedir(), "FutTrack-chaves");
const p12 = join(pasta, "futtrack-android.p12");
const tauriKey = join(pasta, "tauri.key");

if (existsSync(p12) || existsSync(tauriKey)) {
  console.error(`Já existem chaves em ${pasta}. Não as substituo (as apps instaladas dependem delas).`);
  process.exit(1);
}

// Palavra-passe sem aparecer no ecrã (o que se escreve não é mostrado).
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
rl._writeToOutput = () => {};
const linhas = rl[Symbol.asyncIterator]();
async function perguntarSegredo(pergunta) {
  process.stdout.write(pergunta);
  const { value } = await linhas.next();
  process.stdout.write("\n");
  return value ?? "";
}

const senha = await perguntarSegredo("Escolhe uma palavra-passe para as chaves (pelo menos 8 caracteres): ");
if (senha.length < 8) {
  console.error("A palavra-passe tem de ter pelo menos 8 caracteres.");
  process.exit(1);
}
if ((await perguntarSegredo("Repete a palavra-passe: ")) !== senha) {
  console.error("As palavras-passe não são iguais.");
  process.exit(1);
}
rl.close();
mkdirSync(pasta, { recursive: true });

// ---------- Android: certificado próprio (30 anos) num ficheiro PKCS#12, com o nome "futtrack" ----------
console.log("A criar a chave do Android (demora uns segundos)…");
const chaves = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
const cert = forge.pki.createCertificate();
cert.publicKey = chaves.publicKey;
cert.serialNumber = "01" + forge.util.bytesToHex(forge.random.getBytesSync(15));
cert.validity.notBefore = new Date();
cert.validity.notAfter = new Date();
cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 30);
const nome = [{ name: "commonName", value: "FutTrack" }, { name: "organizationName", value: "FutTrack" }];
cert.setSubject(nome);
cert.setIssuer(nome);
cert.sign(chaves.privateKey, forge.md.sha256.create());
const asn1 = forge.pkcs12.toPkcs12Asn1(chaves.privateKey, [cert], senha, { algorithm: "3des", friendlyName: "futtrack" });
const bytes = Buffer.from(forge.asn1.toDer(asn1).getBytes(), "binary");
writeFileSync(p12, bytes);
writeFileSync(join(pasta, "ANDROID_KEYSTORE.txt"), bytes.toString("base64"));

// ---------- Windows: chave das atualizações (Tauri) ----------
console.log("A criar a chave das atualizações do Windows…");
// O Tauri corre com o próprio node (sem passar pela linha de comandos do Windows), para os caminhos
// com espaços (ex.: C:\Users\Nome Apelido) não se partirem. Se falhar, o erro não mostra a palavra-passe.
try {
  execFileSync(process.execPath, [join("node_modules", "@tauri-apps", "cli", "tauri.js"), "signer", "generate", "--ci", "-w", tauriKey, "-p", senha], { stdio: "ignore" });
} catch {
  rmSync(pasta, { recursive: true, force: true });
  console.error("Não foi possível criar a chave das atualizações do Windows. Correste antes \"npm ci\" nesta pasta?");
  process.exit(1);
}
const publica = readFileSync(`${tauriKey}.pub`, "utf8").trim();

writeFileSync(
  join(pasta, "LEIA-ME.txt"),
  `Chaves do FutTrack (criadas em ${new Date().toLocaleString()}).
GUARDA UMA CÓPIA DESTA PASTA NUM SÍTIO SEGURO (ex.: uma pen). Nunca a ponhas no git nem a envies a ninguém.

No GitHub: repositório FutTrack > Settings > Secrets and variables > Actions > New repository secret.
Cria estes 4 segredos (o nome à esquerda, o valor à direita):

  ANDROID_KEYSTORE                     todo o texto do ficheiro ANDROID_KEYSTORE.txt
  ANDROID_KEYSTORE_PASSWORD            a palavra-passe que escolheste
  TAURI_SIGNING_PRIVATE_KEY            todo o texto do ficheiro tauri.key
  TAURI_SIGNING_PRIVATE_KEY_PASSWORD   a palavra-passe que escolheste

A chave PÚBLICA das atualizações (esta pode ser partilhada, vai para src-tauri/tauri.conf.json):
${publica}
`
);

console.log(`
Pronto. As chaves estão em: ${pasta}
Abre o LEIA-ME.txt dessa pasta: diz que segredos criar no GitHub.

Chave pública das atualizações (esta podes partilhar):
${publica}
`);
