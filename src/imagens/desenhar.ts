// Imagens feitas em código: HTML no padrão da marca → PNG pelo Chrome sem janela → WebP (se houver o cwebp).
// A IA só escolhe o tipo e os textos; o desenho é sempre o mesmo, então nada sai torto.
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, writeFileSync, statSync } from "node:fs";
import { resolve, join, extname } from "node:path";
import { RAIZ, ambiente, blog } from "../config.ts";
import { escapar, type EspecCapa, type EspecImagem } from "../artigo.ts";

export function acharChrome(): string {
  const env = ambiente().chromeCaminho;
  if (env && existsSync(env)) return env;
  const candidatos = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  for (const c of candidatos) if (existsSync(c)) return c;
  throw new Error("Não achei o Google Chrome. Instale o Chrome ou informe CHROME_CAMINHO no .env");
}

function temCwebp(): boolean {
  return spawnSync(process.platform === "win32" ? "where" : "which", ["cwebp"]).status === 0;
}

function estiloBase(largura: number, altura: number): string {
  const m = blog().marca;
  return `*{margin:0;padding:0;box-sizing:border-box}html,body{width:${largura}px;height:${altura}px;overflow:hidden}
body{font-family:"${m.fonte}",Arial,sans-serif;color:${m.texto};position:relative}
.tag{display:inline-block;font-weight:800;text-transform:uppercase;letter-spacing:.5px;border-radius:999px}
.bub{background:#fff;color:${m.texto};border-radius:20px 20px 20px 6px;line-height:1.35;font-weight:500;width:fit-content;max-width:80%;box-shadow:0 6px 18px rgba(0,0,0,.14)}
.me{background:#D9FDD3;border-radius:20px 20px 6px 20px;margin-left:auto}
.card{background:#fff;border-radius:22px;box-shadow:0 8px 24px rgba(0,0,0,.08)}
.logo{position:absolute;background:#fff;border-radius:12px;box-shadow:0 4px 14px rgba(0,0,0,.08)}.logo img{display:block}`;
}

function cabecalhoHtml(css: string): string {
  const fonte = encodeURIComponent(blog().marca.fonte).replace(/%20/g, "+");
  return `<!doctype html><html><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=${fonte}:wght@500;600;700;800&display=swap" rel="stylesheet"><style>${css}</style></head><body>`;
}

function nomeLogo(): string {
  return "logo" + extname(blog().marca.logo);
}

function logoHtml(estilo: string, alturaLogo: number): string {
  if (!existsSync(resolve(RAIZ, blog().marca.logo))) return "";
  return `<div class="logo" style="${estilo}"><img src="${nomeLogo()}" style="height:${alturaLogo}px"></div>`;
}

/** O visual (conversa ou lista) usado dentro da capa e das imagens. */
function visualHtml(v: EspecImagem, escala: number): string {
  const m = blog().marca;
  if (v.tipo === "conversa") {
    const msgs = (v.mensagens ?? []).slice(0, 5);
    return (
      `<div style="display:flex;flex-direction:column;gap:${12 * escala}px">` +
      msgs.map((x) => `<div class="bub${x.de === "empresa" ? " me" : ""}" style="font-size:${22 * escala}px;padding:${13 * escala}px ${18 * escala}px">${escapar(x.texto)}</div>`).join("") +
      (v.rodape ? `<div style="align-self:center;margin-top:${6 * escala}px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.25);color:#fff;font-weight:700;font-size:${19 * escala}px;padding:${9 * escala}px ${20 * escala}px;border-radius:999px">${escapar(v.rodape)}</div>` : "") +
      `</div>`
    );
  }
  const itens = (v.itens ?? []).slice(0, 6);
  return (
    `<div class="card" style="padding:${24 * escala}px ${28 * escala}px">` +
    `<div style="font-weight:800;color:${m.corEscura};font-size:${21 * escala}px;margin-bottom:${8 * escala}px">${escapar(v.titulo)}</div>` +
    itens
      .map(
        (i) =>
          `<div style="display:flex;justify-content:space-between;align-items:center;gap:16px;font-size:${23 * escala}px;font-weight:600;color:${m.corMaisEscura};padding:${11 * escala}px 0;border-top:1px solid #E6EEE9"><div>${escapar(i.titulo)}</div>${i.valor ? `<span style="font-size:${19 * escala}px;color:${m.corPrincipal};font-weight:700;white-space:nowrap">${escapar(i.valor)}</span>` : ""}</div>`,
      )
      .join("") +
    `</div>`
  );
}

/** Capa: fundo verde da marca, etiqueta, título grande, subtítulo e um visual. Funciona quadrada ou larga. */
export function capaHtml(c: EspecCapa, largura: number, altura: number): string {
  const m = blog().marca;
  const margem = blog().imagens.margemSegura;
  const larga = largura / altura > 1.4;
  const destaque = c.destaque ? escapar(c.titulo).replace(escapar(c.destaque), `<em style="font-style:normal;color:${m.corClara}">${escapar(c.destaque)}</em>`) : escapar(c.titulo);
  const fundo = `background:radial-gradient(${largura * 0.75}px ${altura * 0.6}px at 85% 8%,${m.corPrincipal} 0%,transparent 60%),linear-gradient(150deg,${m.corEscura},${m.corMaisEscura})`;
  const css = estiloBase(largura, altura) + `body{${fundo};color:#fff}`;
  const tagHtml = `<span class="tag" style="background:${m.corClara};color:${m.corMaisEscura};font-size:${larga ? 21 : 26}px;padding:${larga ? "8px 18px" : "10px 22px"}">${escapar(c.etiqueta)}</span>`;
  if (larga) {
    return (
      cabecalhoHtml(css) +
      `<div style="position:absolute;inset:${margem * 0.5}px ${margem * 0.55}px ${margem * 0.75}px ${margem * 0.65}px;display:flex;align-items:center;gap:48px">` +
      `<div style="flex:1.15">${tagHtml}` +
      `<div style="font-size:56px;font-weight:800;line-height:1.06;margin-top:22px;letter-spacing:-.5px">${destaque}</div>` +
      `<div style="font-size:23px;font-weight:500;opacity:.92;margin-top:18px;line-height:1.4">${escapar(c.subtitulo)}</div></div>` +
      `<div style="flex:1">${visualHtml(c.visual, 0.85)}</div></div>` +
      logoHtml(`left:${margem * 0.65}px;bottom:${margem * 0.3}px;padding:8px 14px`, 24) +
      `</body></html>`
    );
  }
  return (
    cabecalhoHtml(css) +
    `<div style="position:absolute;inset:${margem + 10}px ${margem}px ${margem + 80}px ${margem}px;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(altura * 0.06)}px">` +
    `<div>${tagHtml}` +
    `<div style="font-size:${Math.round(largura * 0.07)}px;font-weight:800;line-height:1.04;margin-top:30px;letter-spacing:-1px">${destaque}</div>` +
    `<div style="font-size:${Math.round(largura * 0.027)}px;font-weight:500;opacity:.92;margin-top:22px;line-height:1.35">${escapar(c.subtitulo)}</div></div>` +
    `<div style="padding:0 30px">${visualHtml(c.visual, largura / 1000)}</div></div>` +
    logoHtml(`left:50%;transform:translateX(-50%);bottom:${margem}px;padding:10px 18px`, 30) +
    `</body></html>`
  );
}

/** Imagem do meio do texto: fundo claro, etiqueta, título e o conteúdo (cartões, passos, conversa ou lista). */
export function imagemHtml(e: EspecImagem): { html: string; altura: number } {
  const m = blog().marca;
  const largura = 1200;
  const itens = (e.itens ?? []).slice(0, 8);
  let corpo = "";
  let altura = 470;
  if (e.tipo === "cartoes") {
    const colunas = Math.min(Math.max(itens.length, 1), itens.length > 4 ? 4 : itens.length);
    const linhas = Math.ceil(itens.length / colunas);
    altura = 215 + linhas * 200;
    corpo =
      `<div style="display:grid;grid-template-columns:repeat(${colunas},1fr);gap:18px;margin-top:28px">` +
      itens
        .map(
          (i, n) =>
            `<div class="card" style="padding:24px"><div style="display:flex;align-items:center;gap:12px"><span style="background:${m.corPrincipal};color:#fff;font-weight:800;border-radius:10px;min-width:38px;height:38px;display:flex;align-items:center;justify-content:center;font-size:19px">${n + 1}</span><div style="font-size:22px;font-weight:800;line-height:1.2">${escapar(i.titulo)}</div></div>` +
            (i.texto ? `<div style="font-size:18px;color:#4A5C66;margin-top:12px;line-height:1.4">${escapar(i.texto)}</div>` : "") +
            (i.valor ? `<div style="font-size:16px;color:${m.corEscura};font-weight:700;margin-top:12px;border-top:1px solid #E6EEE9;padding-top:10px">${escapar(i.valor)}</div>` : "") +
            `</div>`,
        )
        .join("") +
      `</div>`;
  } else if (e.tipo === "passos") {
    const linhas = Math.ceil(itens.length / 4);
    altura = 205 + linhas * 122;
    corpo =
      `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-top:28px">` +
      itens
        .map(
          (i, n) =>
            `<div class="card" style="padding:20px;display:flex;align-items:center;gap:14px;min-height:104px"><span style="background:${m.corPrincipal};color:#fff;font-weight:800;border-radius:50%;min-width:36px;height:36px;display:flex;align-items:center;justify-content:center;font-size:17px">${n + 1}</span><div style="font-size:19px;font-weight:700;line-height:1.25">${escapar(i.titulo)}</div></div>`,
        )
        .join("") +
      `</div>`;
  } else if (e.tipo === "conversa") {
    const n = (e.mensagens ?? []).slice(0, 6).length;
    altura = 240 + n * 78;
    corpo = `<div style="margin:28px auto 0;width:760px;background:#E9E2D8;border-radius:22px;padding:24px">${visualHtml(e, 0.95)}</div>`;
  } else {
    altura = 250 + itens.length * 62;
    corpo = `<div style="margin-top:26px">${visualHtml({ ...e, titulo: e.rodape ?? "" }, 1)}</div>`;
  }
  const css = estiloBase(largura, altura) + `body{background:${m.fundo};padding:48px 56px}`;
  const html =
    cabecalhoHtml(css) +
    `<div style="font-size:18px;font-weight:800;letter-spacing:1.5px;color:${m.corPrincipal};text-transform:uppercase">${escapar(e.etiqueta)}</div>` +
    `<div style="font-size:38px;font-weight:800;line-height:1.12;margin-top:8px">${escapar(e.titulo)}</div>` +
    corpo +
    logoHtml("right:40px;bottom:22px;padding:7px 13px", 20) +
    `</body></html>`;
  return { html, altura };
}

/** Desenha um HTML como imagem. Devolve o caminho do arquivo final (WebP se possível). */
export function desenhar(html: string, largura: number, altura: number, pasta: string, nome: string): string {
  const logo = resolve(RAIZ, blog().marca.logo);
  if (existsSync(logo)) copyFileSync(logo, join(pasta, nomeLogo()));
  const arqHtml = join(pasta, `${nome}.html`);
  const arqPng = join(pasta, `${nome}.png`);
  writeFileSync(arqHtml, html);
  if (ambiente().falso) {
    writeFileSync(arqPng, Buffer.from("89504e470d0a1a0a", "hex"));
    return arqPng;
  }
  execFileSync(
    acharChrome(),
    ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--window-size=${largura},${altura}`, "--virtual-time-budget=5000", `--screenshot=${arqPng}`, `file://${arqHtml}`],
    { stdio: "ignore", timeout: 90_000 },
  );
  if (!existsSync(arqPng) || statSync(arqPng).size < 1000) throw new Error(`O Chrome não gerou a imagem ${nome}`);
  if (temCwebp()) {
    const webp = join(pasta, `${nome}.webp`);
    execFileSync("cwebp", ["-q", "82", arqPng, "-o", webp], { stdio: "ignore" });
    if (existsSync(webp)) return webp;
  }
  return arqPng;
}
