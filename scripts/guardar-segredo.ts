// Guarda no .env o que está copiado (Ctrl+C / Cmd+C), sem mostrar na tela, e limpa a área de transferência.
// Uso: npx tsx scripts/guardar-segredo.ts NOME_DA_VARIAVEL
// Assim a senha ou a chave vai do navegador direto para o .env, sem passar pelo chat com a IA.
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { resolve } from "node:path";

const nome = process.argv[2];
const permitidos = ["WP_SENHA_APLICATIVO", "OPENROUTER_API_KEY", "WP_USUARIO"];
if (!nome || !permitidos.includes(nome)) {
  console.error(`Uso: npx tsx scripts/guardar-segredo.ts ${permitidos.join(" | ")}`);
  process.exit(1);
}

function lerClipboard(): string {
  if (process.platform === "darwin") return execSync("pbpaste", { encoding: "utf8" });
  if (process.platform === "win32") return execSync("powershell -NoProfile -Command Get-Clipboard", { encoding: "utf8" });
  try {
    return execSync("xclip -selection clipboard -o", { encoding: "utf8" });
  } catch {
    return execSync("wl-paste", { encoding: "utf8" });
  }
}

function limparClipboard(): void {
  try {
    if (process.platform === "darwin") execSync("printf '' | pbcopy");
    else if (process.platform === "win32") execSync("powershell -NoProfile -Command Set-Clipboard -Value $null");
    else execSync("printf '' | xclip -selection clipboard");
  } catch {
    /* sem como limpar: avisa abaixo */
  }
}

const valor = lerClipboard().trim();
if (!valor) {
  console.error("A área de transferência está vazia. Copie o valor (Cmd+C ou Ctrl+C) e rode de novo.");
  process.exit(1);
}
if (/\s{2,}|\n/.test(valor) || valor.length > 300) {
  console.error("O que está copiado não parece uma chave ou senha (tem quebra de linha ou é longo demais). Copie só o valor e rode de novo.");
  process.exit(1);
}

const env = resolve(import.meta.dirname, "..", ".env");
if (!existsSync(env)) copyFileSync(resolve(import.meta.dirname, "..", ".env.example"), env);
const linhas = readFileSync(env, "utf8").split(/\r?\n/);
const i = linhas.findIndex((l) => l.startsWith(`${nome}=`));
if (i >= 0) linhas[i] = `${nome}=${valor}`;
else linhas.push(`${nome}=${valor}`);
writeFileSync(env, linhas.join("\n"), { mode: 0o600 });
limparClipboard();
console.log(`${nome} guardado no .env (${valor.length} caracteres). A área de transferência foi limpa.`);
