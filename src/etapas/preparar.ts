// Prepara o trabalho da semana (e a notícia): escolhe, escreve, revisa, desenha as imagens e deixa tudo numa pasta.
// Depois decide: simulação, esperar o seu ok no painel, ou já aprovado (modo automático, dentro das regras).
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve, basename } from "node:path";
import { RAIZ, ambiente, blog } from "../config.ts";
import { banco, atualizarTrabalho, lerEstado, registrar, trabalho } from "../db.ts";
import { artigoParaHtml, blocosParaHtml, escapar, type Acrescimo, type Artigo, type Bloco, type EspecCapa } from "../artigo.ts";
import { capaHtml, desenhar, imagemHtml } from "../imagens/desenhar.ts";
import { pedirJson, TetoAtingido } from "../ia/openrouter.ts";
import { contextoDoNegocio } from "../ia/instrucoes.ts";
import { resumoPaginas } from "../google/searchconsole.ts";
import { buscarNoticias, noticiasNaSemana } from "../noticias/buscar.ts";
import { escolherPauta, type Decisao } from "./escolher.ts";
import { escreverAcrescimos, escreverArtigo, reunirMaterial } from "./escrever.ts";
import { campeas as paginasCampeas, normalizarUrl, parecidos, resumoDosPosts, lerTexto } from "./contexto.ts";
import type { Problema } from "./checar.ts";

export interface ImagemPlano {
  arquivo: string;
  alt: string;
  legenda?: string;
}

export interface Plano {
  decisao: Decisao;
  artigo?: Artigo;
  acrescimos?: Acrescimo[];
  seo?: { tituloSeo: string; metaDescricao: string; palavraChave: string };
  problemas: Problema[];
  imagens: Record<string, ImagemPlano>; // chave → arquivo na pasta
  capaQuadrada?: string;
  capaLarga?: string;
  noticia?: { titulo: string; url: string; fonte: string };
  guiaRelacionadoId?: number;
  textoNovidade?: string;
}

export function podeMexerNoSite(): boolean {
  const a = ambiente();
  if (a.falso) return process.env.REDATOR_FALSO_PUBLICAR === "1"; // simulação completa: "publica" num WordPress de mentira
  return a.modo !== "simulacao" && a.publicarDeVerdade && lerEstado("envio_real") === "1";
}

export function aprovacoesSemMudanca(): number {
  return Number(lerEstado("aprovacoes_sem_mudanca", "0"));
}

/** O que acontece com um trabalho pronto, pelas regras que você escolheu. */
export function decidirStatus(tipo: string): "simulado" | "aguardando" | "aprovado" {
  if (!podeMexerNoSite()) return "simulado";
  const a = ambiente();
  const r = blog().regras;
  if (a.modo !== "automatico") return "aguardando";
  if (tipo === "juntar" || tipo === "acrescentar") return r.fusoesAutomaticas ? "aprovado" : "aguardando";
  return aprovacoesSemMudanca() >= r.aprovacoesAntesDoAutomatico ? "aprovado" : "aguardando";
}

function slugDe(t: string): string {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

function criarPasta(nome: string): string {
  const pasta = resolve(RAIZ, ambiente().falso ? "data/simulacao" : "data/saida", `${new Date().toISOString().slice(0, 10)}-${slugDe(nome)}`);
  mkdirSync(pasta, { recursive: true });
  return pasta;
}

/** Desenha a capa (quadrada para o tema, larga para compartilhar) e as imagens do meio do texto. */
function desenharTudo(plano: Plano, pasta: string, capa: EspecCapa | null, blocos: Bloco[]): void {
  const cfg = blog().imagens;
  const base = slugDe(plano.artigo?.slug ?? plano.decisao.palavra);
  if (capa) {
    plano.capaQuadrada = basename(desenhar(capaHtml(capa, cfg.capa.largura, cfg.capa.altura), cfg.capa.largura, cfg.capa.altura, pasta, `${base}-capa`));
    plano.capaLarga = basename(desenhar(capaHtml(capa, cfg.compartilhamento.largura, cfg.compartilhamento.altura), cfg.compartilhamento.largura, cfg.compartilhamento.altura, pasta, `${base}-capa-compartilhar`));
  }
  for (const b of blocos) {
    if (b.tipo !== "imagem") continue;
    const { html, altura } = imagemHtml(b.imagem);
    const arq = desenhar(html, 1200, altura, pasta, `${base}-${slugDe(b.chave)}`);
    plano.imagens[b.chave] = { arquivo: basename(arq), alt: b.alt, legenda: b.legenda };
  }
}

/** Prévia em HTML para o painel (as imagens apontam para os arquivos da pasta). */
function gravarPrevia(plano: Plano, pasta: string, trabalhoId: number): void {
  const imgs = Object.fromEntries(Object.entries(plano.imagens).map(([k, v], i) => [k, { id: i + 1, url: `/arquivo/${trabalhoId}/${v.arquivo}`, alt: v.alt, legenda: v.legenda }]));
  let corpo = "";
  if (plano.artigo) corpo = artigoParaHtml(plano.artigo, imgs);
  else if (plano.acrescimos)
    corpo = plano.acrescimos.map((a) => `<p style="background:#fff7d6;padding:6px 10px;border-radius:6px"><b>Entra em:</b> ${escapar(a.depoisDoTitulo)}</p>` + blocosParaHtml(a.blocos, "campea", imgs)).join("<hr>");
  if (plano.acrescimos && !plano.acrescimos.length) corpo = "<p><b>Nenhum acréscimo:</b> a página campeã já responde as buscas.</p>";
  const juntar = plano.decisao.juntarPostIds ?? [];
  if (juntar.length) corpo = `<p style="background:#e8f6ee;padding:6px 10px;border-radius:6px"><b>Redirecionamento 301:</b> os posts ${juntar.join(", ")} vão para o lixo e passam a levar para o post ${plano.decisao.alvoPostId}.</p>` + corpo;
  const capa = plano.capaQuadrada ? `<img src="/arquivo/${trabalhoId}/${plano.capaQuadrada}" style="width:360px;border-radius:12px"> <img src="/arquivo/${trabalhoId}/${plano.capaLarga}" style="width:420px;border-radius:12px">` : "";
  writeFileSync(join(pasta, "previa.html"), `${capa}<h1>${escapar(plano.artigo?.titulo ?? plano.decisao.palavra)}</h1>${corpo.replace(/<!--[\s\S]*?-->/g, "")}`);
  writeFileSync(join(pasta, "plano.json"), JSON.stringify(plano, null, 2));
}

function novoTrabalho(d: Decisao): number {
  const r = banco()
    .prepare("INSERT INTO trabalhos (tipo, palavra, status, motivo, alvo_post_id) VALUES (?, ?, 'preparando', ?, ?)")
    .run(d.tipo, d.palavra, d.motivo, d.alvoPostId ?? null);
  return Number(r.lastInsertRowid);
}

async function finalizar(id: number, plano: Plano, pasta: string): Promise<void> {
  gravarPrevia(plano, pasta, id);
  const status = plano.problemas.length ? "bloqueado" : decidirStatus(plano.decisao.tipo);
  atualizarTrabalho(id, { status, pasta: pasta.replace(RAIZ + "/", ""), plano: JSON.stringify(plano), erro: plano.problemas.length ? plano.problemas.map((p) => p.texto).join(" | ").slice(0, 2000) : null });
  registrar(plano.problemas.length ? "aviso" : "info", `Trabalho ${id} (${plano.decisao.tipo}: "${plano.decisao.palavra}") ficou ${status}${plano.problemas.length ? ` com ${plano.problemas.length} problema(s)` : ""}. Pasta: ${pasta}`);
}

/** A rodada da semana: pauta → texto → revisão → imagens → pasta. Devolve o id do trabalho. */
export async function prepararSemana(): Promise<number | null> {
  // Se a pauta escolhida não tiver nada a fazer (a campeã já responde tudo), tenta a próxima, até 3 vezes.
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const d = await escolherPauta();
    if (!d) return null;
    const id = await prepararDecisao(d);
    if (!(trabalho(id).nota ?? "").startsWith("Nada a fazer")) return id;
  }
  return null;
}

export async function prepararDecisao(d: Decisao): Promise<number> {
  const id = novoTrabalho(d);
  try {
    const m = await reunirMaterial(d);
    const plano: Plano = { decisao: d, problemas: [], imagens: {} };
    if (d.tipo === "acrescentar") {
      const r = await escreverAcrescimos(d, m);
      plano.acrescimos = r.acrescimos;
      plano.seo = r.seo;
      plano.problemas = r.problemas;
      if (!r.acrescimos.length && !(d.juntarPostIds ?? []).length && !r.problemas.length) {
        atualizarTrabalho(id, { status: "recusado", nota: "Nada a fazer: a página campeã já responde essas buscas", plano: JSON.stringify(plano) });
        registrar("info", `Trabalho ${id}: nada a acrescentar na página campeã; a pauta fica em observação por 4 semanas`);
        return id;
      }
      const pasta = criarPasta(d.palavra);
      desenharTudo(plano, pasta, null, r.acrescimos.flatMap((a) => a.blocos));
      await finalizar(id, plano, pasta);
    } else {
      let r = await escreverArtigo(d, m);
      if (r.problemas.length) {
        registrar("aviso", `Trabalho ${id}: ainda com problemas depois da correção; escrevendo de novo do zero`);
        r = await escreverArtigo(d, m, `Atenção: uma versão anterior teve estes problemas, não os repita:\n${r.problemas.map((p) => `- ${p.texto}`).join("\n")}`);
      }
      plano.artigo = r.artigo;
      plano.problemas = r.problemas;
      const pasta = criarPasta(r.artigo.slug);
      desenharTudo(plano, pasta, r.artigo.capa, r.artigo.blocos);
      await finalizar(id, plano, pasta);
    }
  } catch (e) {
    const msg = (e as Error).message;
    atualizarTrabalho(id, { status: "erro", erro: msg.slice(0, 2000) });
    registrar("erro", `Trabalho ${id} falhou: ${msg}`);
    if (e instanceof TetoAtingido) throw e;
  }
  return id;
}

/** A notícia da semana: só o que uma fonte oficial confirma e que afeta o público do blog. */
export async function prepararNoticia(): Promise<number | null> {
  const b = blog();
  if (!b.noticias.ativo) return null;
  if (noticiasNaSemana() >= b.regras.noticiasPorSemana) {
    registrar("info", "Notícia: o limite da semana já foi usado");
    return null;
  }
  const { oficiais, imprensa, erros } = await buscarNoticias();
  for (const e of erros) registrar("aviso", `Notícias: ${e}`);
  if (!oficiais.length) {
    registrar("info", "Notícias: nada novo nas fontes oficiais");
    return null;
  }
  const t = await pedirJson<{ escolhida: number; motivo: string; palavra: string }>({
    etapa: "noticias:triagem",
    rapido: true,
    sistema: `Você faz a triagem de notícias para o blog ${b.site.nome}. Assunto do blog: ${b.noticias.assunto}. Escolha no máximo UMA novidade das fontes oficiais que mude algo prático para o público (${b.publico.quem}): regra nova, preço ou cobrança, recurso novo ou removido, prazo. Ignore eventos, marketing genérico, resultados financeiros e assuntos de outros produtos.`,
    usuario: `## Fontes oficiais (só pode escolher daqui)\n${oficiais.map((o, i) => `${i}. [${o.data.slice(0, 10)}] ${o.titulo} (${o.fonte}) ${o.url}\n   ${o.resumo.slice(0, 400)}`).join("\n")}\n\n## O que a imprensa está comentando (só para saber o que interessa às pessoas)\n${imprensa.map((o) => `- [${o.data.slice(0, 10)}] ${o.titulo} (${o.fonte})`).join("\n") || "- nada"}\n\nResponda {"escolhida": número da fonte oficial ou -1 se nenhuma serve, "motivo": "1 frase", "palavra": "a busca que alguém faria no Google sobre isso, em ${b.site.idioma}"}`,
  });
  const item = oficiais[t.escolhida];
  if (!item || t.escolhida < 0) {
    registrar("info", `Notícias: nenhuma serve nesta semana (${t.motivo})`);
    return null;
  }
  banco().prepare("UPDATE noticias_vistas SET usada = 1 WHERE url = ?").run(item.url);
  const d: Decisao = { palavra: t.palavra, tipo: "noticia", alvoPostId: null, juntarPostIds: [], pilar: false, motivo: `${item.titulo} (${item.fonte}). ${t.motivo}`, buscasRelacionadas: [] };
  const id = novoTrabalho(d);
  try {
    const m = await reunirMaterial(d, [{ nome: item.fonte, url: item.url }]);
    if (!m.fontes.some((f) => f.url === item.url)) {
      const texto = await lerTexto(item.url, 20000);
      if (!texto) throw new Error(`Não consegui ler a fonte oficial ${item.url}`);
      m.fontes.unshift({ nome: item.fonte, url: item.url, texto });
    }
    const hoje = new Date().toLocaleDateString("pt-BR");
    const extra = `Escreva uma NOTÍCIA (não um guia) sobre a novidade abaixo, usando só o que a fonte oficial diz.
Notícia: ${item.titulo}
Fonte oficial: ${item.fonte} (${item.url})
Data de hoje: ${hoje}
- Primeiro parágrafo: o que mudou, desde quando e quem anunciou, com link para a fonte oficial.
- Depois: quem é afetado, o que muda na prática para o público, o que fazer (passos), prazos e perguntas frequentes.
- Entre 600 e 1000 palavras. Texto próprio; no máximo UMA citação curta entre aspas.
- A capa usa a etiqueta "NOVIDADE".
- Se houver data em que a mudança passa a valer, informe em "prazo" (AAAA-MM-DD); senão null.
- Termine com "Fonte: [nome](url)" num parágrafo e a fonte na lista "fontes".`;
    let r = await escreverArtigo(d, m, extra);
    if (r.problemas.length) r = await escreverArtigo(d, m, `${extra}\n\nUma versão anterior teve estes problemas, não os repita:\n${r.problemas.map((p) => `- ${p.texto}`).join("\n")}`);
    const plano: Plano = { decisao: d, artigo: r.artigo, problemas: r.problemas, imagens: {}, noticia: { titulo: item.titulo, url: item.url, fonte: item.fonte } };
    // O guia relacionado ganha um parágrafo "Novidade" com link para a notícia (nunca uma página campeã).
    const posts = await resumoDosPosts();
    const campeas = paginasCampeas();
    const guia = parecidos(t.palavra, posts, 5).find((p) => !campeas.has(p.url));
    if (guia) {
      plano.guiaRelacionadoId = guia.id;
      const n = await pedirJson<{ texto: string }>({
        etapa: "noticias:novidade",
        rapido: true,
        sistema: `Você escreve uma frase curta (até 30 palavras), neutra e factual, em ${b.site.idioma}, resumindo uma novidade para avisar leitores de um guia antigo.\n\n${contextoDoNegocio()}`,
        usuario: `Novidade: ${r.artigo.titulo}. Resumo: ${r.artigo.resumo}\nResponda {"texto":"..."}`,
      });
      plano.textoNovidade = n.texto;
    }
    const pasta = criarPasta(r.artigo.slug);
    desenharTudo(plano, pasta, r.artigo.capa, r.artigo.blocos);
    await finalizar(id, plano, pasta);
  } catch (e) {
    atualizarTrabalho(id, { status: "erro", erro: (e as Error).message.slice(0, 2000) });
    registrar("erro", `Notícia ${id} falhou: ${(e as Error).message}`);
    if (e instanceof TetoAtingido) throw e;
  }
  return id;
}

export function planoDe(id: number): Plano {
  const t = trabalho(id);
  if (!t.plano) throw new Error(`Trabalho ${id} não tem plano`);
  return JSON.parse(t.plano) as Plano;
}
