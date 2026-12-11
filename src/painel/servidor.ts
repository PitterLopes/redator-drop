// Painel local (só no seu computador): o que o Redator Drop fez, o que espera o seu ok, e os botões.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { resolve, extname, basename } from "node:path";
import { RAIZ, ambiente, blog } from "../config.ts";
import { atualizarTrabalho, banco, gravarEstado, registrar, trabalho, type Trabalho } from "../db.ts";
import { escapar } from "../artigo.ts";
import { gastoDoMes } from "../ia/openrouter.ts";
import { aprovacoesSemMudanca, podeMexerNoSite, prepararNoticia, prepararSemana } from "../etapas/preparar.ts";
import { gerarIdeiasDeVideo, ideiasDeVideo, marcarIdeia, type IdeiaVideo } from "../etapas/videos.ts";
import { citacoesDoMes } from "../etapas/citacoes.ts";
import { agoraNoFuso, estaOcupado, passo, publicarAprovados } from "../rotina.ts";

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
.estado{display:flex;justify-content:space-between;align-items:center;gap:16px;border-radius:14px;padding:16px 20px;margin-bottom:16px;font-size:15px}.estado b{font-size:18px}
.estado.verde{background:#e6f6ec;border:1px solid #a7dcb8}.estado.amarelo{background:#fff7d6;border:1px solid #f1d27a}
h3{margin:26px 0 10px;font-size:16px}.conta{background:#b45309;color:#fff;border-radius:999px;padding:1px 9px;font-size:13px}
.pend{display:flex;justify-content:space-between;align-items:center;gap:16px;background:#fff;border-radius:12px;padding:14px 18px;margin-bottom:8px;box-shadow:0 1px 3px rgba(0,0,0,.06);text-decoration:none;color:inherit;border-left:5px solid #b45309}
.pend b{display:block;font-size:16px}.pend small{color:#5b6b62}.pend .ir{color:${m.corPrincipal};font-weight:700;white-space:nowrap}.pend.prob{border-left-color:#b91c1c}.pend .erro{display:block;color:#b91c1c;font-size:13px}
.video{margin-bottom:12px}.video b{font-size:17px;display:block;margin:2px 0 6px}.video ol{margin:6px 0 8px 20px;padding:0}.video p{margin:6px 0}
.vazio{background:#fff;border-radius:12px;padding:16px 18px;color:#5b6b62;box-shadow:0 1px 3px rgba(0,0,0,.06)}
.barra{height:6px;background:#e7ece9;border-radius:999px;margin-top:8px;overflow:hidden}.barra i{display:block;height:100%;background:${m.corPrincipal}}
.num{text-align:right;white-space:nowrap}.nota{color:#5b6b62;font-size:13px}details{margin-top:18px}summary{cursor:pointer;color:#5b6b62;font-weight:600;margin-bottom:10px}
.previa img{max-width:100%}.previa table{box-shadow:none}pre{white-space:pre-wrap;background:#fff;padding:12px;border-radius:10px;font-size:13px}
</style></head><body><header><b>Redator Drop</b><span>${escapar(blog().site.nome)}</span><a href="/">Painel</a><a href="/videos">Vídeos</a><a href="/registro">Registro</a></header><main>${corpo}</main></body></html>`;
}

function etiqueta(status: string): string {
  const [txt, cor] = STATUS[status] ?? [status, "#6b7280"];
  return `<span class="st" style="background:${cor}">${escapar(txt)}</span>`;
}

function botao(acao: string, texto: string, classe = ""): string {
  return `<form method="post" action="${acao}"><button class="${classe}">${escapar(texto)}</button></form>`;
}

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Data da próxima rodada semanal, no fuso do blog (ex.: "segunda, 14/12 às 09:00"). */
function proximaRodada(): string {
  const r = blog().regras;
  const agora = agoraNoFuso();
  const feita = !!banco().prepare("SELECT 1 FROM rodadas WHERE chave = ?").get(`semana:${agora.semana}`);
  let falta = (r.diaDaSemana - agora.diaDaSemana + 7) % 7;
  const jaPassou = falta > 0 ? (agora.diaDaSemana + 6) % 7 > (r.diaDaSemana + 6) % 7 : agora.hora >= r.hora;
  if (falta === 0 && jaPassou) falta = feita ? 7 : 0;
  if (!feita && jaPassou && falta !== 7) return "na próxima volta do relógio (até 10 min)";
  const d = new Date(`${agora.dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + falta);
  return `${DIAS[r.diaDaSemana]}, ${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")} às ${r.hora}`;
}

/** Cliques e impressões do blog nos últimos 28 dias medidos e nos 28 anteriores. */
function resultado28(): { cliques: number; impressoes: number; cliquesAntes: number; impressoesAntes: number; ate: string | null } {
  const fim = (banco().prepare("SELECT MAX(dia) AS d FROM metricas").get() as { d: string | null }).d;
  if (!fim) return { cliques: 0, impressoes: 0, cliquesAntes: 0, impressoesAntes: 0, ate: null };
  const soma = (de: string, ate: string) =>
    banco().prepare("SELECT COALESCE(SUM(cliques),0) AS c, COALESCE(SUM(impressoes),0) AS i FROM metricas WHERE dia > date(?, ?) AND dia <= date(?, ?)").get(fim, de, fim, ate) as { c: number; i: number };
  const agora = soma("-28 days", "+0 days");
  const antes = soma("-56 days", "-28 days");
  return { cliques: agora.c, impressoes: agora.i, cliquesAntes: antes.c, impressoesAntes: antes.i, ate: fim };
}

function variacao(agora: number, antes: number): string {
  if (!antes) return "";
  const p = Math.round(((agora - antes) / antes) * 100);
  const cor = p > 0 ? "#15803d" : p < 0 ? "#b91c1c" : "#5b6b62";
  return `<span style="color:${cor};font-weight:600">${p > 0 ? "▲" : p < 0 ? "▼" : "="} ${Math.abs(p)}%</span> <small style="display:inline">contra os 28 dias antes</small>`;
}

function tituloDe(t: Trabalho): string {
  try {
    const p = JSON.parse(t.plano ?? "{}") as { artigo?: { titulo?: string }; acrescimos?: unknown[]; decisao?: { juntarPostIds?: number[] } };
    if (p.artigo?.titulo) return p.artigo.titulo;
    const n = p.decisao?.juntarPostIds?.length ?? 0;
    if (n && !(p.acrescimos ?? []).length) return `${n} post(s) repetido(s) juntado(s) à página “${t.palavra}”`;
  } catch {
    /* sem plano */
  }
  return t.palavra;
}

function data(iso: string | null | undefined): string {
  return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "";
}

function inicio(): string {
  const a = ambiente();
  const r = blog().regras;
  const lista = banco().prepare("SELECT * FROM trabalhos ORDER BY id DESC LIMIT 200").all() as unknown as Trabalho[];
  const envio = podeMexerNoSite();
  const simulacao = a.modo === "simulacao" || !a.publicarDeVerdade;
  const pendentes = lista.filter((t) => ["aguardando", "bloqueado", "erro"].includes(t.status));
  const andamento = lista.filter((t) => ["preparando", "aprovado", "publicando"].includes(t.status));
  const publicados = lista.filter((t) => t.status === "publicado");
  const historico = lista.filter((t) => ["recusado", "simulado", "voltou"].includes(t.status));
  const mes = new Date().toISOString().slice(0, 7);
  const noMes = publicados.filter((t) => (t.publicado_em ?? "").startsWith(mes)).length;
  const res = resultado28();
  const gasto = gastoDoMes();
  const pct = Math.min(100, Math.round((gasto / Math.max(a.tetoMensalUsd, 0.01)) * 100));
  const faltam = Math.max(0, r.aprovacoesAntesDoAutomatico - aprovacoesSemMudanca());

  // 1. Uma frase: o sistema está publicando ou não, e o que falta.
  let estado: string;
  if (simulacao)
    estado = `<div class="estado amarelo"><div><b>Modo simulação: nada vai para o site.</b><br>O Redator Drop escreve e mostra aqui. Para publicar, peça ao Claude Code para ligar (ou mude <code>MODO</code> e <code>PUBLICAR_DE_VERDADE=true</code> no <code>.env</code> e reinicie).</div></div>`;
  else if (!envio)
    estado = `<div class="estado amarelo"><div><b>Pausado: nada vai para o site.</b><br>Os trabalhos são preparados e ficam esperando.</div>${botao("/envio-real/ligar", "Ligar envio real")}</div>`;
  else
    estado = `<div class="estado verde"><div><b>Ligado: publicando no ${escapar(blog().site.url.replace(/^https?:\/\//, ""))}.</b><br>${
      a.modo === "automatico"
        ? faltam
          ? `Artigos novos esperam o seu ok (faltam ${faltam} aprovação(ões) sem mudança para saírem sozinhos).`
          : "Artigos novos saem sozinhos."
        : "Todo trabalho espera o seu ok."
    }${a.modo === "automatico" && r.fusoesAutomaticas ? " Fusões e acréscimos em páginas campeãs saem sozinhos." : ""}</div>${botao("/envio-real/desligar", "Pausar", "sec")}</div>`;

  // 2. O que precisa de você.
  const cartaoPendente = (t: Trabalho): string => {
    const problema = t.status !== "aguardando";
    return `<a class="pend${problema ? " prob" : ""}" href="/trabalho/${t.id}"><div><small>${escapar(NOMES[t.tipo] ?? t.tipo)} · ${data(t.criado_em)}</small><b>${escapar(tituloDe(t))}</b>${problema ? `<span class="erro">${escapar((t.erro ?? "Veja o que aconteceu").slice(0, 160))}</span>` : ""}</div><span class="ir">${problema ? "Ver o problema" : "Ler e aprovar"} →</span></a>`;
  };
  const precisa = pendentes.length
    ? pendentes.map(cartaoPendente).join("")
    : `<div class="vazio">Nada espera por você. ${andamento.length ? "" : `Próximo artigo: <b>${escapar(proximaRodada())}</b>.`}</div>`;

  const fazendo = andamento.length
    ? `<h3>Em andamento</h3>${andamento.map((t) => `<a class="pend" href="/trabalho/${t.id}"><div><small>${escapar(NOMES[t.tipo] ?? t.tipo)}</small><b>${escapar(tituloDe(t))}</b></div>${etiqueta(t.status)}</a>`).join("")}`
    : "";

  // 3. O que já foi para o site e o que rendeu.
  const cliquesDe = (url: string): number =>
    res.ate ? (banco().prepare("SELECT COALESCE(SUM(cliques),0) AS c FROM metricas WHERE pagina = ? AND dia > date(?, '-28 days')").get(url, res.ate) as { c: number }).c : 0;
  const linhasPub = publicados
    .map((t) => {
      const agora = t.url ? cliquesDe(t.url) : 0;
      const antes = t.cliques_antes;
      return `<tr><td>${data(t.publicado_em)}</td><td><a href="/trabalho/${t.id}">${escapar(tituloDe(t))}</a><br><small>${escapar(NOMES[t.tipo] ?? t.tipo)}${t.url ? ` · <a href="${escapar(t.url)}" target="_blank">abrir no site ↗</a>` : ""}</small></td><td class="num">${antes ?? "–"}</td><td class="num"><b>${agora}</b></td><td>${t.revisado ? "revisado" : t.revisar_em ? `revisão em ${data(t.revisar_em)}` : ""}</td></tr>`;
    })
    .join("");
  const tabelaPub = publicados.length
    ? `<table><tr><th>Data</th><th>Página</th><th class="num">Cliques antes</th><th class="num">Cliques (28 dias)</th><th>Revisão</th></tr>${linhasPub}</table>`
    : `<div class="vazio">Nada publicado ainda.</div>`;

  const linhasHist = historico
    .map((t) => `<tr><td>${data(t.criado_em)}</td><td><a href="/trabalho/${t.id}">${escapar(tituloDe(t))}</a><br><small>${escapar(NOMES[t.tipo] ?? t.tipo)}${t.nota ? ` · ${escapar(t.nota.slice(0, 120))}` : ""}</small></td><td>${etiqueta(t.status)}</td></tr>`)
    .join("");

  // 4. As IAs com busca citam o blog? (medido uma vez por mês)
  const cit = citacoesDoMes();
  const citadas = cit.filter((c) => c.citado).length;
  const hostDe = (u: string): string => {
    try {
      return new URL(u).hostname.replace(/^www\./, "");
    } catch {
      return u;
    }
  };
  const linhasCit = cit
    .map((c) => {
      const fontes = (JSON.parse(c.fontes) as string[]).slice(0, 4).map(hostDe);
      return `<tr><td>${escapar(c.pergunta)}</td><td>${c.citado ? `<span class="st" style="background:#15803d">Citado (${c.posicao}ª fonte)</span>` : `<span class="st" style="background:#6b7280">Não citado</span>`}</td><td><small>${escapar([...new Set(fontes)].join(", "))}</small></td></tr>`;
    })
    .join("");
  const blocoCit = cit.length
    ? `<details><summary>Citado por IA em ${citadas} de ${cit.length} perguntas (${escapar(cit[0].mes.slice(5))}/${escapar(cit[0].mes.slice(0, 4))})</summary><table><tr><th>Pergunta feita à IA</th><th>O blog foi citado?</th><th>Quem a IA citou primeiro</th></tr>${linhasCit}</table><p class="nota">Uma IA com busca na internet responde cada pergunta e o sistema anota as fontes que ela citou. É uma amostra de um dia: o resultado varia a cada consulta.</p></details>`
    : "";

  const novasIdeias = blog().videos && blog().videos!.ativo !== false ? ideiasDeVideo("nova") : [];
  const blocoVideos = novasIdeias.length
    ? `<h3>Ideias de vídeo para o YouTube <span class="conta" style="background:#1d4ed8">${novasIdeias.length}</span></h3>${novasIdeias
        .slice(0, 3)
        .map((i) => `<a class="pend" style="border-left-color:#1d4ed8" href="/videos"><div><small>${escapar(i.duracao)}${i.busca ? ` · busca: “${escapar(i.busca)}”` : ""}</small><b>${escapar(i.titulo)}</b></div><span class="ir">Ver roteiro →</span></a>`)
        .join("")}${novasIdeias.length > 3 ? `<p class="nota"><a href="/videos">Ver as ${novasIdeias.length} ideias</a></p>` : ""}`
    : "";

  const atualizar = estaOcupado() || andamento.length ? `<meta http-equiv="refresh" content="20">` : "";
  return pagina(
    "Painel",
    `${atualizar}${estado}
<div class="cartoes">
<div class="c"><small>Próximo artigo</small><b>${escapar(proximaRodada())}</b><small>${estaOcupado() ? "Trabalhando agora…" : `${noMes} publicado(s) neste mês`}</small></div>
<div class="c"><small>Cliques do Google (28 dias)</small><b>${res.cliques}</b> ${variacao(res.cliques, res.cliquesAntes)}<small>${res.ate ? `${res.impressoes.toLocaleString("pt-BR")} impressões · medido até ${data(res.ate)}` : "Search Console ainda não medido"}</small></div>
<div class="c"><small>Citado por IA</small><b>${cit.length ? `${citadas} de ${cit.length}` : "–"}</b><small>${cit.length ? "perguntas em que a IA citou o blog" : "primeira medição em andamento"}</small></div>
<div class="c"><small>Gasto com IA no mês</small><b>US$ ${gasto.toFixed(2)}</b> <small style="display:inline">de ${a.tetoMensalUsd}</small><div class="barra"><i style="width:${pct}%;${pct >= 80 ? "background:#b91c1c" : ""}"></i></div></div>
</div>
<h3>Precisa de você${pendentes.length ? ` <span class="conta">${pendentes.length}</span>` : ""}</h3>${precisa}
${fazendo}
<h3>No site</h3>${tabelaPub}
<p class="nota">Os cliques vêm das buscas que o Search Console mostra. Ele esconde as buscas raras, então o total real costuma ser maior.</p>
${blocoVideos}
${blocoCit}
${historico.length ? `<details><summary>Descartados e simulações (${historico.length})</summary><table>${linhasHist}</table></details>` : ""}
<details><summary>Fazer agora, sem esperar o dia marcado</summary><p>${botao("/rodar/semana", "Preparar um artigo", "sec")} ${botao("/rodar/noticia", "Procurar uma notícia", "sec")} ${botao("/rodar/passo", "Medir o Google e revisar", "sec")}</p></details>`,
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

function cartaoVideo(i: IdeiaVideo, comBotoes: boolean): string {
  const topicos = (JSON.parse(i.roteiro || "[]") as string[]).map((t) => `<li>${escapar(t)}</li>`).join("");
  const acoes = comBotoes && i.status === "nova" ? `<p>${botao(`/videos/${i.id}/gravado`, "Já gravei", "sec")} ${botao(`/videos/${i.id}/descartada`, "Descartar", "sec")}</p>` : "";
  return `<div class="c video"><small>${escapar(i.duracao)}${i.busca ? ` · busca: “${escapar(i.busca)}”` : ""}${i.status !== "nova" ? ` · ${i.status === "gravado" ? "gravado" : "descartada"}` : ""}</small><b>${escapar(i.titulo)}</b>
<p><b style="font-size:14px">Abertura:</b> ${escapar(i.gancho)}</p><ol>${topicos}</ol>
<p class="nota">${escapar(i.motivo)}${i.artigo ? ` · <a href="${escapar(i.artigo)}" target="_blank">artigo para citar na descrição ↗</a>` : ""}</p>${acoes}</div>`;
}

function videosHtml(): string {
  const todas = ideiasDeVideo();
  const novas = todas.filter((i) => i.status === "nova");
  const outras = todas.filter((i) => i.status !== "nova");
  const v = blog().videos;
  if (!v || v.ativo === false) return pagina("Vídeos", `<div class="vazio">As ideias de vídeo estão desligadas. Para ligar, acrescente <code>"videos": { "ativo": true, "tema": "..." }</code> no <code>config/blog.json</code>.</div>`);
  return pagina(
    "Vídeos",
    `<h2 style="margin:0 0 4px">Ideias de vídeo para o YouTube</h2><p class="nota">Tema: ${escapar(v.tema ?? blog().temas.foco.join(", "))}. O sistema sugere ${v.porSemana ?? 5} por semana; você grava. ${botao("/videos/gerar", "Gerar mais ideias agora", "sec")}</p>
${novas.map((i) => cartaoVideo(i, true)).join("") || `<div class="vazio">Nenhuma ideia nova. Clique em “Gerar mais ideias agora”.</div>`}
${outras.length ? `<details><summary>Gravados e descartados (${outras.length})</summary>${outras.map((i) => cartaoVideo(i, false)).join("")}</details>` : ""}`,
  );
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
    if (url.pathname === "/videos") return html(videosHtml());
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
  m = url.pathname.match(/^\/videos\/(\d+)\/(gravado|descartada)$/);
  if (m) {
    marcarIdeia(Number(m[1]), m[2] as "gravado" | "descartada");
    return voltarPara("/videos");
  }
  if (url.pathname === "/videos/gerar") {
    emSegundoPlano("vídeos", gerarIdeiasDeVideo);
    return voltarPara("/videos");
  }
  if (url.pathname === "/envio-real/ligar") {
    const a = ambiente();
    if (a.modo !== "simulacao" && a.publicarDeVerdade && !a.falso) {
      gravarEstado("envio_real", "1");
      registrar("aviso", "Envio real LIGADO no painel");
      emSegundoPlano("publicar", publicarAprovados);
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
