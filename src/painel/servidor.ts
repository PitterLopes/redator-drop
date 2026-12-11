// Painel local (só no seu computador): o que o Redator Drop fez, o que espera o seu ok, e os botões.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { resolve, extname, basename } from "node:path";
import { RAIZ, ambiente, blog } from "../config.ts";
import { atualizarTrabalho, banco, gravarEstado, registrar, trabalho, type Trabalho } from "../db.ts";
import { escapar } from "../artigo.ts";
import { gastoDoMes } from "../ia/openrouter.ts";
import { aprovacoesSemMudanca, podeMexerNoSite, prepararNoticia, prepararSemana } from "../etapas/preparar.ts";
import { estaOcupado, passo, publicarAprovados } from "../rotina.ts";

const NOMES: Record<string, string> = {
  novo: "Artigo novo",
  atualizar: "Atualização",
  acrescentar: "Acréscimos (página campeã)",
  juntar: "Fusão com 301",
  noticia: "Notícia",
};

const STATUS: Record<string, [string, string]> = {
  preparando: ["Escrevendo", "#6b7280"],
  simulado: ["Simulação", "#6b7280"],
  aguardando: ["Espera o seu ok", "#b45309"],
  aprovado: ["Aprovado, publicando", "#1d4ed8"],
  publicando: ["Publicando", "#1d4ed8"],
  publicado: ["Publicado", "#15803d"],
  recusado: ["Recusado", "#6b7280"],
  bloqueado: ["Barrado na checagem", "#b91c1c"],
  erro: ["Erro", "#b91c1c"],
  voltou: ["Voltou à versão anterior", "#b45309"],
};

function pagina(titulo: string, corpo: string): string {
  const m = blog().marca;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapar(titulo)} · Redator Drop</title>
<style>
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;background:#f6f7f6;color:#17211b}
header{background:${m.corEscura};color:#fff;padding:14px 24px;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
header b{font-size:18px}header a{color:#fff;opacity:.85;text-decoration:none}main{max-width:1080px;margin:0 auto;padding:20px}
.cartoes{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:18px}
.c{background:#fff;border-radius:12px;padding:14px 16px;box-shadow:0 1px 3px rgba(0,0,0,.06)}.c small{color:#5b6b62;display:block}.c b{font-size:20px}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.06)}
td,th{padding:10px 12px;border-bottom:1px solid #eef1ef;text-align:left;vertical-align:top}th{font-size:13px;color:#5b6b62;font-weight:600}
.st{display:inline-block;padding:2px 10px;border-radius:999px;color:#fff;font-size:12px;font-weight:600;white-space:nowrap}
button{font:inherit;border:0;border-radius:10px;padding:8px 14px;cursor:pointer;background:${m.corPrincipal};color:#fff;font-weight:600}
button.sec{background:#e7ece9;color:#17211b}button.perigo{background:#b91c1c}form{display:inline}
.aviso{background:#fff7d6;border:1px solid #f1d27a;border-radius:12px;padding:12px 16px;margin-bottom:16px}
.ok{background:#e6f6ec;border:1px solid #a7dcb8}.previa{background:#fff;border-radius:12px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
.previa img{max-width:100%}.previa table{box-shadow:none}pre{white-space:pre-wrap;background:#fff;padding:12px;border-radius:10px;font-size:13px}
</style></head><body><header><b>Redator Drop</b><span>${escapar(blog().site.nome)}</span><a href="/">Painel</a><a href="/registro">Registro</a></header><main>${corpo}</main></body></html>`;
}

function etiqueta(status: string): string {
  const [txt, cor] = STATUS[status] ?? [status, "#6b7280"];
  return `<span class="st" style="background:${cor}">${escapar(txt)}</span>`;
}

function botao(acao: string, texto: string, classe = ""): string {
  return `<form method="post" action="${acao}"><button class="${classe}">${escapar(texto)}</button></form>`;
}

function inicio(): string {
  const a = ambiente();
  const r = blog().regras;
  const lista = banco().prepare("SELECT * FROM trabalhos ORDER BY id DESC LIMIT 60").all() as unknown as Trabalho[];
  const espera = lista.filter((t) => t.status === "aguardando").length;
  const envio = podeMexerNoSite();
  const dias = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  let avisos = "";
  if (a.modo === "simulacao" || !a.publicarDeVerdade)
    avisos += `<div class="aviso"><b>Modo simulação.</b> O Redator Drop escreve e mostra aqui, mas não mexe no site. Para publicar de verdade: <code>MODO=aprovacao</code> (ou <code>automatico</code>) e <code>PUBLICAR_DE_VERDADE=true</code> no <code>.env</code>, reinicie, e ligue o envio real abaixo.</div>`;
  else if (!envio)
    avisos += `<div class="aviso">O <code>.env</code> permite publicar, mas o <b>envio real está desligado</b> aqui no painel. ${botao("/envio-real/ligar", "Ligar envio real")}</div>`;
  else avisos += `<div class="aviso ok"><b>Envio real ligado</b> (modo ${escapar(a.modo)}). ${botao("/envio-real/desligar", "Desligar", "sec")}</div>`;
  if (espera) avisos += `<div class="aviso"><b>${espera} trabalho(s) esperando o seu ok.</b></div>`;
  const auto = a.modo === "automatico" ? `${Math.min(aprovacoesSemMudanca(), r.aprovacoesAntesDoAutomatico)} de ${r.aprovacoesAntesDoAutomatico} aprovações sem mudança` : a.modo;
  const linhas = lista
    .map(
      (t) =>
        `<tr><td>${t.id}</td><td>${escapar(t.criado_em.slice(0, 10))}</td><td>${escapar(NOMES[t.tipo] ?? t.tipo)}</td><td><a href="/trabalho/${t.id}">${escapar(t.palavra)}</a>${t.url ? `<br><small><a href="${escapar(t.url)}" target="_blank">${escapar(t.url)}</a></small>` : ""}</td><td>${etiqueta(t.status)}</td></tr>`,
    )
    .join("");
  return pagina(
    "Painel",
    `${avisos}<div class="cartoes">
<div class="c"><small>Modo</small><b>${escapar(auto)}</b></div>
<div class="c"><small>Artigo da semana</small><b>${dias[r.diaDaSemana]} ${escapar(r.hora)}</b></div>
<div class="c"><small>Gasto de IA no mês</small><b>US$ ${gastoDoMes().toFixed(2)}</b> <small>teto US$ ${a.tetoMensalUsd}</small></div>
<div class="c"><small>Agora</small><b>${estaOcupado() ? "Trabalhando…" : "Parado"}</b></div></div>
<p>${botao("/rodar/semana", "Preparar o artigo da semana agora", "sec")} ${botao("/rodar/noticia", "Procurar notícia agora", "sec")} ${botao("/rodar/passo", "Medir e revisar agora", "sec")}</p>
<table><tr><th>#</th><th>Data</th><th>Tipo</th><th>Pauta</th><th>Situação</th></tr>${linhas || `<tr><td colspan="5">Nada ainda. O primeiro artigo sai no próximo ${dias[r.diaDaSemana]} às ${escapar(r.hora)}, ou clique em “Preparar o artigo da semana agora”.</td></tr>`}</table>`,
  );
}

function detalhe(id: number): string {
  const t = trabalho(id);
  const previa = t.pasta && existsSync(resolve(RAIZ, t.pasta, "previa.html")) ? readFileSync(resolve(RAIZ, t.pasta, "previa.html"), "utf8") : "<p>Sem prévia.</p>";
  let botoes = "";
  if (t.status === "aguardando")
    botoes = `<div class="aviso">${botao(`/aprovar/${id}?sem=1`, "Aprovar e publicar")} ${botao(`/aprovar/${id}?sem=0`, "Aprovar (vou ajustar no WordPress)", "sec")} ${botao(`/recusar/${id}`, "Recusar", "perigo")}<br><small>“Aprovar e publicar” conta para o modo automático: depois de ${blog().regras.aprovacoesAntesDoAutomatico} aprovações sem mudança, os artigos novos saem sozinhos.</small></div>`;
  if (["bloqueado", "erro"].includes(t.status)) botoes = `<div class="aviso">${botao(`/recusar/${id}`, "Descartar", "sec")}</div>`;
  let plano = "";
  try {
    const p = JSON.parse(t.plano ?? "{}") as { decisao?: { juntarPostIds?: number[]; alvoPostId?: number }; artigo?: { tituloSeo: string; metaDescricao: string; slug: string }; noticia?: { url: string; fonte: string } };
    plano = `<div class="c" style="margin-bottom:16px"><small>Por que esta pauta</small>${escapar(t.motivo ?? "")}
${p.artigo ? `<small>Título no Google</small>${escapar(p.artigo.tituloSeo)}<small>Meta descrição</small>${escapar(p.artigo.metaDescricao)}<small>Endereço</small>/${escapar(p.artigo.slug)}/` : ""}
${p.decisao?.alvoPostId ? `<small>Página que muda</small>post ${p.decisao.alvoPostId}` : ""}
${p.decisao?.juntarPostIds?.length ? `<small>Posts que recebem 301 e vão para o lixo</small>${p.decisao.juntarPostIds.join(", ")}` : ""}
${p.noticia ? `<small>Fonte oficial</small><a href="${escapar(p.noticia.url)}" target="_blank">${escapar(p.noticia.fonte)}</a>` : ""}
${t.erro ? `<small>Problemas</small><pre>${escapar(t.erro)}</pre>` : ""}${t.nota ? `<small>Nota</small>${escapar(t.nota)}` : ""}</div>`;
  } catch {
    /* plano ilegível */
  }
  return pagina(`Trabalho ${id}`, `<p><a href="/">← voltar</a></p><h2>${escapar(NOMES[t.tipo] ?? t.tipo)}: ${escapar(t.palavra)} ${etiqueta(t.status)}</h2>${botoes}${plano}<div class="previa">${previa}</div>`);
}

function registroHtml(): string {
  const linhas = banco().prepare("SELECT em, nivel, texto FROM registro ORDER BY id DESC LIMIT 200").all() as { em: string; nivel: string; texto: string }[];
  return pagina("Registro", `<table><tr><th>Quando</th><th></th><th>O que aconteceu</th></tr>${linhas.map((l) => `<tr><td style="white-space:nowrap">${escapar(l.em)}</td><td>${escapar(l.nivel)}</td><td>${escapar(l.texto)}</td></tr>`).join("")}</table>`);
}

function arquivo(res: ServerResponse, id: number, nome: string): void {
  const t = trabalho(id);
  const limpo = basename(nome);
  const caminho = resolve(RAIZ, t.pasta ?? "", limpo);
  if (!t.pasta || !existsSync(caminho)) {
    res.writeHead(404).end();
    return;
  }
  const tipos: Record<string, string> = { ".webp": "image/webp", ".png": "image/png", ".html": "text/html; charset=utf-8", ".json": "application/json" };
  res.writeHead(200, { "Content-Type": tipos[extname(limpo)] ?? "application/octet-stream" }).end(readFileSync(caminho));
}

function emSegundoPlano(nome: string, f: () => Promise<unknown>): void {
  f().catch((e) => registrar("erro", `${nome}: ${(e as Error).message}`));
}

function mesmaOrigem(req: IncomingMessage): boolean {
  const origem = req.headers.origin ?? req.headers.referer ?? "";
  if (!origem) return true; // formulários do próprio painel sempre mandam; ferramentas locais (curl) não
  try {
    return new URL(origem).host === req.headers.host;
  } catch {
    return false;
  }
}

async function tratar(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? "/", "http://local");
  const voltarPara = (para = "/"): void => {
    res.writeHead(303, { Location: para }).end();
  };
  const html = (h: string): void => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(h);
  };
  if (req.method === "GET") {
    if (url.pathname === "/") return html(inicio());
    if (url.pathname === "/registro") return html(registroHtml());
    let m = url.pathname.match(/^\/trabalho\/(\d+)$/);
    if (m) return html(detalhe(Number(m[1])));
    m = url.pathname.match(/^\/arquivo\/(\d+)\/([^/]+)$/);
    if (m) return arquivo(res, Number(m[1]), decodeURIComponent(m[2]));
    res.writeHead(404).end("não encontrado");
    return;
  }
  if (req.method !== "POST" || !mesmaOrigem(req)) {
    res.writeHead(403).end();
    return;
  }
  let m = url.pathname.match(/^\/aprovar\/(\d+)$/);
  if (m) {
    const id = Number(m[1]);
    if (trabalho(id).status === "aguardando") {
      atualizarTrabalho(id, { status: "aprovado", nota: url.searchParams.get("sem") === "1" ? "aprovado sem mudança" : "aprovado com ajustes" });
      if (url.searchParams.get("sem") === "1") gravarEstado("aprovacoes_sem_mudanca", String(aprovacoesSemMudanca() + 1));
      else gravarEstado("aprovacoes_sem_mudanca", "0");
      registrar("info", `Trabalho ${id} aprovado no painel`);
      emSegundoPlano("publicar", publicarAprovados);
    }
    return voltarPara(`/trabalho/${id}`);
  }
  m = url.pathname.match(/^\/recusar\/(\d+)$/);
  if (m) {
    const id = Number(m[1]);
    if (["aguardando", "bloqueado", "erro", "simulado"].includes(trabalho(id).status)) {
      atualizarTrabalho(id, { status: "recusado" });
      gravarEstado("aprovacoes_sem_mudanca", "0");
      registrar("info", `Trabalho ${id} recusado no painel`);
    }
    return voltarPara("/");
  }
  if (url.pathname === "/envio-real/ligar") {
    const a = ambiente();
    if (a.modo !== "simulacao" && a.publicarDeVerdade && !a.falso) {
      gravarEstado("envio_real", "1");
      registrar("aviso", "Envio real LIGADO no painel");
    }
    return voltarPara();
  }
  if (url.pathname === "/envio-real/desligar") {
    gravarEstado("envio_real", "0");
    registrar("aviso", "Envio real desligado no painel");
    return voltarPara();
  }
  if (url.pathname === "/rodar/semana") emSegundoPlano("semana", prepararSemana);
  else if (url.pathname === "/rodar/noticia") emSegundoPlano("notícia", prepararNoticia);
  else if (url.pathname === "/rodar/passo") emSegundoPlano("passo", passo);
  return voltarPara();
}

export function iniciarPainel(): void {
  const porta = ambiente().painelPorta;
  createServer((req, res) => {
    tratar(req, res).catch((e) => {
      registrar("erro", `Painel: ${(e as Error).message}`);
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }).end(`Erro: ${(e as Error).message}`);
    });
  }).listen(porta, "127.0.0.1", () => registrar("info", `Painel em http://localhost:${porta}`));
}
