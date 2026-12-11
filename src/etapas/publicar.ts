// Publica um trabalho aprovado: guarda cópia do que vai mudar, sobe as imagens, publica, cria os 301,
// liga os links internos e confere a página no ar como um visitante.
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { RAIZ, ambiente, blog } from "../config.ts";
import { acao, atualizarTrabalho, registrar, trabalho } from "../db.ts";
import { artigoParaHtml, blocosParaHtml, emLinha, escapar, htmlParaTexto, type ImagemEnviada } from "../artigo.ts";
import { lerComoVisitante, wp, type Post } from "../wordpress/cliente.ts";
import { desempenho, resumoPaginas, ultimoDiaMedido } from "../google/searchconsole.ts";
import { checarNadaSaiu } from "./checar.ts";
import { campeas as paginasCampeas, limparCachePosts, normalizarUrl, parecidos, postsDoBlog, resumoDosPosts } from "./contexto.ts";
import { agendarPauta } from "./escolher.ts";
import { planoDe, podeMexerNoSite, type Plano } from "./preparar.ts";

const META = {
  titulo: "_yoast_wpseo_title",
  descricao: "_yoast_wpseo_metadesc",
  palavra: "_yoast_wpseo_focuskw",
  ogImagem: "_yoast_wpseo_opengraph-image",
  ogImagemId: "_yoast_wpseo_opengraph-image-id",
  twImagem: "_yoast_wpseo_twitter-image",
  twImagemId: "_yoast_wpseo_twitter-image-id",
};

function conteudoRaw(p: Post): string {
  return p.content.raw ?? p.content.rendered;
}

function feitoComConstrutor(p: Post): boolean {
  return /elementor-widget|et_pb_section|vc_row|fl-builder/.test(p.content.rendered);
}

async function subirImagens(plano: Plano, pasta: string, id: number): Promise<{ imagens: Record<string, ImagemEnviada>; capa?: ImagemEnviada; larga?: ImagemEnviada }> {
  const imagens: Record<string, ImagemEnviada> = {};
  for (const [chave, i] of Object.entries(plano.imagens)) {
    const m = await wp().enviarMidia(join(pasta, i.arquivo), i.alt, i.alt, i.legenda);
    imagens[chave] = { id: m.id, url: m.source_url, alt: i.alt, legenda: i.legenda };
    acao(id, "midia", { id: m.id, arquivo: i.arquivo });
  }
  let capa: ImagemEnviada | undefined;
  let larga: ImagemEnviada | undefined;
  const titulo = plano.artigo?.titulo ?? plano.decisao.palavra;
  if (plano.capaQuadrada) {
    const m = await wp().enviarMidia(join(pasta, plano.capaQuadrada), `Capa do artigo: ${titulo}`, titulo);
    capa = { id: m.id, url: m.source_url, alt: titulo };
    acao(id, "midia", { id: m.id, arquivo: plano.capaQuadrada });
  }
  if (plano.capaLarga) {
    const m = await wp().enviarMidia(join(pasta, plano.capaLarga), `Imagem de compartilhamento: ${titulo}`, `${titulo} (compartilhar)`);
    larga = { id: m.id, url: m.source_url, alt: titulo };
    acao(id, "midia", { id: m.id, arquivo: plano.capaLarga });
  }
  return { imagens, capa, larga };
}

/** Insere blocos numa página existente sem tirar nada. */
export function inserirAcrescimo(html: string, onde: string, novo: string): string {
  const norm = (t: string) => htmlParaTexto(t).toLowerCase().replace(/\s+/g, " ").trim();
  if (onde === "fim") return html + "\n\n" + novo;
  if (onde === "inicio") {
    const fimP = html.search(/<\/p>/i);
    if (fimP < 0) return novo + "\n\n" + html;
    let corte = fimP + 4;
    const comentario = html.slice(corte).match(/^\s*<!-- \/wp:paragraph -->/);
    if (comentario) corte += comentario[0].length;
    return html.slice(0, corte) + "\n\n" + novo + "\n\n" + html.slice(corte);
  }
  const titulos = [...html.matchAll(/<h([2-4])[^>]*>([\s\S]*?)<\/h\1>/gi)];
  if (onde === "antes-das-perguntas") {
    const faq = titulos.find((t) => /perguntas frequentes|faq|d[uú]vidas/i.test(htmlParaTexto(t[2])));
    if (!faq) return html + "\n\n" + novo;
    const inicio = html.lastIndexOf("<!-- wp:heading", faq.index!);
    const corte = inicio >= 0 && faq.index! - inicio < 200 ? inicio : faq.index!;
    return html.slice(0, corte) + novo + "\n\n" + html.slice(corte);
  }
  const alvo = titulos.find((t) => norm(t[2]) === norm(onde)) ?? titulos.find((t) => norm(t[2]).includes(norm(onde)));
  if (!alvo) return html + "\n\n" + novo;
  const nivel = Number(alvo[1]);
  const proximo = titulos.find((t) => t.index! > alvo.index! && Number(t[1]) <= nivel);
  if (!proximo) return html + "\n\n" + novo;
  const inicio = html.lastIndexOf("<!-- wp:heading", proximo.index!);
  const corte = inicio >= 0 && proximo.index! - inicio < 200 ? inicio : proximo.index!;
  return html.slice(0, corte) + novo + "\n\n" + html.slice(corte);
}

function paragrafo(html: string): string {
  return `<!-- wp:paragraph -->\n<p>${html}</p>\n<!-- /wp:paragraph -->`;
}

/** Troca, em todos os posts, links para endereços antigos pelo endereço novo. */
async function trocarLinks(antigos: string[], novo: string, id: number): Promise<number> {
  const alvos = antigos.map(normalizarUrl);
  let trocados = 0;
  for (const p of await postsDoBlog(true)) {
    let c = conteudoRaw(p);
    const antes = c;
    for (const a of alvos) {
      const semBarra = a.replace(/\/$/, "");
      c = c.split(`href="${a}"`).join(`href="${novo}"`).split(`href="${semBarra}"`).join(`href="${novo}"`);
    }
    if (c !== antes) {
      await wp().atualizarPost(p.id, { content: c });
      acao(id, "link_trocado", { post: p.id, antigos: alvos, novo });
      trocados++;
    }
  }
  return trocados;
}

/** "Leia também" nos posts mais parecidos (nunca nas páginas campeãs). */
async function ligarRelacionados(url: string, titulo: string, palavra: string, id: number, copia: Record<number, unknown>, pular?: number): Promise<void> {
  const campeas = paginasCampeas();
  const posts = await resumoDosPosts();
  const todos = await postsDoBlog();
  let feitos = 0;
  for (const r of parecidos(palavra, posts, 6)) {
    if (feitos >= 2 || r.url === normalizarUrl(url) || campeas.has(r.url)) continue;
    const p = todos.find((x) => x.id === r.id);
    // O guia que já ganhou o parágrafo "Novidade" fica de fora: a lista em memória não tem esse parágrafo e gravar por cima o apagaria.
    if (!p || p.id === pular || feitoComConstrutor(p) || conteudoRaw(p).includes(url)) continue;
    copia[p.id] = { titulo: p.title.raw, conteudo: conteudoRaw(p) };
    await wp().atualizarPost(p.id, { content: conteudoRaw(p) + "\n\n" + paragrafo(`<strong>Leia também:</strong> <a href="${escapar(url)}">${escapar(titulo)}</a>`) });
    acao(id, "link_relacionado", { post: p.id, para: url });
    feitos++;
  }
}

async function conferirNoAr(url: string, titulo: string, temFaq = false): Promise<string[]> {
  const avisos: string[] = [];
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    const r = await lerComoVisitante(url);
    if (r.status === 200) {
      const h = r.html;
      if (!/<meta[^>]+name="description"/i.test(h) && !h.includes("simulado")) avisos.push("a página está sem meta descrição");
      if (!/og:image/i.test(h) && !h.includes("simulado")) avisos.push("a página está sem imagem de compartilhamento");
      if (!htmlParaTexto(h).toLowerCase().includes(titulo.toLowerCase().slice(0, 25)) && !h.includes("simulado")) avisos.push("o título não aparece na página");
      if (temFaq && !/"@type"\s*:\s*"FAQPage"/.test(h) && !h.includes("simulado")) avisos.push("a marcação FAQ não apareceu na página (o WordPress pode ter removido o script)");
      return avisos;
    }
    await new Promise((ok) => setTimeout(ok, 8000 * tentativa));
  }
  return ["a página não abriu (status diferente de 200)"];
}

async function conferir301(de: string, para: string): Promise<boolean> {
  if (ambiente().falso) return true;
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    const r = await lerComoVisitante(de);
    if (r.status === 301 && normalizarUrl(new URL(r.destino, de).toString()) === normalizarUrl(para)) return true;
    await new Promise((ok) => setTimeout(ok, 8000 * tentativa));
  }
  return false;
}

export async function publicar(id: number): Promise<void> {
  if (!podeMexerNoSite()) throw new Error("O envio real está desligado. Nada foi publicado.");
  const t = trabalho(id);
  if (t.status !== "aprovado") throw new Error(`Trabalho ${id} está "${t.status}", não "aprovado"`);
  const plano = planoDe(id);
  const pasta = resolve(RAIZ, t.pasta!);
  const d = plano.decisao;
  const b = blog();
  atualizarTrabalho(id, { status: "publicando" });
  const copia: Record<number, unknown> = {};
  try {
    // 1. Cópia de tudo que vai mudar, antes de mexer.
    const idsAntes = [d.alvoPostId, ...(d.juntarPostIds ?? []), plano.guiaRelacionadoId].filter((x): x is number => !!x);
    const antes: Record<number, Post> = {};
    for (const pid of idsAntes) {
      const p = await wp().post(pid);
      antes[pid] = p;
      copia[pid] = { titulo: p.title.raw, conteudo: conteudoRaw(p), meta: p.meta, link: p.link };
    }
    writeFileSync(join(pasta, "copia-antes.json"), JSON.stringify(copia, null, 2));
    const alvo = d.alvoPostId ? antes[d.alvoPostId] : undefined;
    if (alvo && feitoComConstrutor(alvo)) throw new Error("A página foi feita com um construtor visual (Elementor ou parecido); o Redator Drop não mexe nela");

    // 2. Imagens.
    const { imagens, capa, larga } = await subirImagens(plano, pasta, id);

    let post: Post;
    if (d.tipo === "acrescentar") {
      // 3a. Página campeã: só acréscimos.
      let html = conteudoRaw(alvo!);
      if (!(plano.acrescimos ?? []).length) registrar("info", `Trabalho ${id}: a campeã já responde tudo; só os redirecionamentos serão feitos`);
      for (const a of plano.acrescimos ?? []) html = inserirAcrescimo(html, a.depoisDoTitulo, blocosParaHtml(a.blocos, alvo!.slug, imagens));
      const sumiu = checarNadaSaiu(htmlParaTexto(conteudoRaw(alvo!)), htmlParaTexto(html));
      if (sumiu.length) throw new Error(sumiu[0].texto);
      const meta: Record<string, string> = {};
      const m = (alvo!.meta ?? {}) as Record<string, string>;
      if (!m[META.titulo] && plano.seo?.tituloSeo) meta[META.titulo] = plano.seo.tituloSeo;
      if (!m[META.descricao] && plano.seo?.metaDescricao) meta[META.descricao] = plano.seo.metaDescricao;
      post = await wp().atualizarPost(alvo!.id, { content: html, ...(Object.keys(meta).length ? { meta } : {}) });
      acao(id, "post_atualizado", { post: alvo!.id, tipo: "acrescimos" });
    } else {
      // 3b. Artigo novo, atualização, fusão ou notícia.
      const a = plano.artigo!;
      const dados: Record<string, unknown> = {
        title: a.titulo,
        content: artigoParaHtml(a, imagens),
        excerpt: a.resumo,
        status: "publish",
        meta: {
          [META.titulo]: a.tituloSeo,
          [META.descricao]: a.metaDescricao,
          [META.palavra]: a.palavraChave,
          ...(larga ? { [META.ogImagem]: larga.url, [META.ogImagemId]: String(larga.id), [META.twImagem]: larga.url, [META.twImagemId]: String(larga.id) } : {}),
        },
      };
      if (capa) dados.featured_media = capa.id;
      if (alvo) {
        post = await wp().atualizarPost(alvo.id, dados);
        acao(id, "post_atualizado", { post: alvo.id, tipo: d.tipo });
      } else {
        if (b.wordpress.categoriaPadrao) dados.categories = [b.wordpress.categoriaPadrao];
        post = await wp().criarPost({ ...dados, slug: a.slug });
        acao(id, "post_criado", { post: post.id, url: post.link });
      }
    }
    const url = post.link;
    atualizarTrabalho(id, { post_id: post.id, url });

    // 4. Fusão: 301 dos posts juntados para a página principal, e posts antigos para o lixo.
    const avisos: string[] = [];
    if ((d.tipo === "juntar" || d.tipo === "acrescentar") && (d.juntarPostIds ?? []).length) {
      const antigos: string[] = [];
      for (const pid of d.juntarPostIds) {
        const velho = antes[pid];
        await wp().criarRedirecionamento(velho.link, url);
        acao(id, "redirecionamento", { de: velho.link, para: url });
        await wp().lixo(pid);
        acao(id, "lixo", { post: pid });
        antigos.push(velho.link);
      }
      limparCachePosts();
      for (const de of antigos) if (!(await conferir301(de, url))) avisos.push(`o 301 de ${de} ainda não responde`);
      const n = await trocarLinks(antigos, url, id);
      if (n) registrar("info", `Trabalho ${id}: links trocados em ${n} post(s)`);
    }

    // 5. Links: notícia avisa o guia; artigo novo ganha "Leia também" em posts parecidos.
    if (d.tipo === "noticia" && plano.guiaRelacionadoId && plano.textoNovidade) {
      const g = antes[plano.guiaRelacionadoId];
      const data = new Date().toLocaleDateString("pt-BR");
      const novo = paragrafo(`<strong>Novidade (${data}):</strong> ${emLinha(plano.textoNovidade)} <a href="${escapar(url)}">Leia a notícia</a>.`);
      await wp().atualizarPost(g.id, { content: inserirAcrescimo(conteudoRaw(g), "inicio", novo) });
      acao(id, "link_relacionado", { post: g.id, para: url, tipo: "novidade" });
    }
    if (d.tipo === "novo" || d.tipo === "noticia") await ligarRelacionados(url, plano.artigo!.titulo, d.palavra, id, copia, d.tipo === "noticia" ? plano.guiaRelacionadoId : undefined);
    writeFileSync(join(pasta, "copia-antes.json"), JSON.stringify(copia, null, 2));

    // 6. Conferência como visitante.
    avisos.push(...(await conferirNoAr(url, plano.artigo?.titulo ?? htmlParaTexto(post.title.rendered), !!plano.artigo?.blocos.some((b) => b.tipo === "faq"))));

    // 7. Marca a revisão de 4 semanas (ou do prazo da notícia).
    const dia = ultimoDiaMedido();
    const antesDesempenho = dia ? desempenho(url, null, dia) : null;
    const prazo = plano.artigo?.prazo && /^\d{4}-\d{2}-\d{2}$/.test(plano.artigo.prazo) ? plano.artigo.prazo : null;
    const revisar = new Date(Date.now() + 28 * 86400_000).toISOString().slice(0, 10);
    atualizarTrabalho(id, {
      status: "publicado",
      publicado_em: new Date().toISOString(),
      revisar_em: prazo && prazo < revisar ? prazo : revisar,
      posicao_antes: antesDesempenho?.impressoes ? antesDesempenho.posicao : null,
      cliques_antes: antesDesempenho?.cliques ?? null,
      erro: avisos.length ? `Publicado, mas: ${avisos.join("; ")}` : null,
    });
    if (prazo) agendarPauta(d.palavra, `rever a notícia depois do prazo de ${prazo}`);
    registrar(avisos.length ? "aviso" : "info", `Publicado: ${url}${avisos.length ? ` (avisos: ${avisos.join("; ")})` : ""}`);
  } catch (e) {
    writeFileSync(join(pasta, "copia-antes.json"), JSON.stringify(copia, null, 2));
    atualizarTrabalho(id, { status: "erro", erro: `Falhou ao publicar: ${(e as Error).message}`.slice(0, 2000) });
    registrar("erro", `Trabalho ${id}: falhou ao publicar: ${(e as Error).message}`);
    throw e;
  }
}

/** Volta uma página ao que era antes (usa a cópia guardada na pasta do trabalho). */
export async function voltar(id: number, motivo: string): Promise<void> {
  const t = trabalho(id);
  const arq = resolve(RAIZ, t.pasta ?? "", "copia-antes.json");
  if (!existsSync(arq)) throw new Error("Não há cópia guardada deste trabalho");
  const copia = JSON.parse(readFileSync(arq, "utf8")) as Record<string, { titulo?: string; conteudo: string; meta?: Record<string, unknown> }>;
  const alvo = t.alvo_post_id ? copia[String(t.alvo_post_id)] : undefined;
  if (!alvo) throw new Error("A cópia não tem a página principal");
  await wp().atualizarPost(t.alvo_post_id!, { title: alvo.titulo, content: alvo.conteudo, ...(alvo.meta ? { meta: alvo.meta } : {}) });
  acao(id, "volta", { post: t.alvo_post_id, motivo });
  atualizarTrabalho(id, { status: "voltou", nota: motivo, revisado: 1 });
  registrar("aviso", `Trabalho ${id}: a página ${t.url} voltou à versão anterior (${motivo})`);
}
