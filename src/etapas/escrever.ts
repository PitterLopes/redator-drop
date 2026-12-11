// Escreve o artigo (novo, atualização, fusão ou notícia), revisa com uma segunda leitura e corrige uma vez.
import { blog } from "../config.ts";
import { registrar } from "../db.ts";
import { htmlParaTexto, textoDoArtigo, type Acrescimo, type Artigo } from "../artigo.ts";
import { pedirJson } from "../ia/openrouter.ts";
import { ESTRUTURA_JSON, contextoDoNegocio, sistemaRedator } from "../ia/instrucoes.ts";
import { pesquisarVariacoes } from "../google/sugestoes.ts";
import { resumoBuscas } from "../google/searchconsole.ts";
import { lerTexto, listaDePosts, parecidos, postsDoBlog, resumoDosPosts } from "./contexto.ts";
import { checarAfirmacoes, checarLinks, checarNadaSaiu, checarSeo, type Problema } from "./checar.ts";
import type { Decisao } from "./escolher.ts";

export interface Material {
  buscas: string;
  variacoes: string[];
  postsRelacionados: string;
  urlsInternas: Set<string>;
  fontes: { nome: string; url: string; texto: string }[];
  textoAtual?: string; // atualizar/acrescentar/juntar: o que já está no ar
  externosPermitidos: string[];
}

/** Junta os dados para a escrita: buscas reais, variações do autocompletar, posts para linkar e fontes oficiais. */
export async function reunirMaterial(d: Pick<Decisao, "palavra" | "buscasRelacionadas" | "alvoPostId" | "juntarPostIds">, fontesExtras: { nome: string; url: string }[] = []): Promise<Material> {
  const b = blog();
  const todasBuscas = resumoBuscas(90, 1);
  const chave = d.palavra.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
  const buscas = todasBuscas
    .filter((r) => chave.filter((w) => r.busca.toLowerCase().includes(w)).length >= Math.min(2, chave.length))
    .slice(0, 40)
    .map((r) => `- "${r.busca}": ${r.impressoes} impressões, posição ${r.posicao.toFixed(1)}`)
    .join("\n");
  const variacoes = await pesquisarVariacoes(d.palavra);
  const posts = await resumoDosPosts();
  const rel = parecidos([d.palavra, ...(d.buscasRelacionadas ?? [])].join(" "), posts, 20).filter((p) => p.id !== d.alvoPostId && !(d.juntarPostIds ?? []).includes(p.id));
  const fontesLista = [...fontesExtras, ...b.fontesOficiais];
  const fontes: Material["fontes"] = [];
  for (const f of fontesLista.slice(0, 6)) {
    const texto = await lerTexto(f.url, 12000);
    if (texto) fontes.push({ ...f, texto });
  }
  let textoAtual: string | undefined;
  if (d.alvoPostId) {
    const ids = [d.alvoPostId, ...(d.juntarPostIds ?? [])];
    const todos = await postsDoBlog();
    textoAtual = ids
      .map((id) => todos.find((p) => p.id === id))
      .filter(Boolean)
      .map((p) => `### Post ${p!.id}: ${htmlParaTexto(p!.title.raw ?? p!.title.rendered)} (${p!.link})\n${htmlParaTexto(p!.content.raw ?? p!.content.rendered).slice(0, 20000)}`)
      .join("\n\n");
  }
  return {
    buscas,
    variacoes,
    postsRelacionados: listaDePosts(rel),
    urlsInternas: new Set(posts.map((p) => p.url)),
    fontes,
    textoAtual,
    externosPermitidos: fontesLista.map((f) => f.url),
  };
}

function blocoMaterial(m: Material): string {
  return `## Buscas reais que já trazem o blog ao Google (Search Console, 90 dias)
${m.buscas || "- (sem dados ainda)"}

## O que as pessoas digitam no Google (autocompletar)
${m.variacoes.map((v) => `- ${v}`).join("\n") || "- (nada)"}

## Posts do blog que você pode linkar (título | endereço | desempenho)
${m.postsRelacionados || "- (nenhum)"}

## Fontes oficiais lidas agora (use para conferir fatos; cite com link quando usar)
${m.fontes.map((f) => `### ${f.nome} (${f.url})\n${f.texto.slice(0, 6000)}`).join("\n\n") || "- (nenhuma)"}`;
}

function pedidoPorTipo(d: Decisao, m: Material): string {
  const b = blog();
  const minimo = d.pilar ? b.regras.palavrasPilar : b.regras.palavrasMinimas;
  const base = `Palavra-chave principal: "${d.palavra}". Outras buscas que o mesmo artigo deve cobrir: ${(d.buscasRelacionadas ?? []).join("; ") || "-"}.
Por que esta pauta: ${d.motivo}
Tamanho: no mínimo ${minimo} palavras de texto útil (sem enrolação).`;
  if (d.tipo === "novo") return `Escreva um artigo NOVO.\n${base}`;
  if (d.tipo === "atualizar")
    return `REESCREVA o post abaixo no mesmo endereço (o slug deve continuar o mesmo). Aproveite o que estiver certo, corrija o que estiver errado ou velho, e cubra o que faltar para a busca.\n${base}\n\n## Post atual\n${m.textoAtual}`;
  if (d.tipo === "juntar")
    return `JUNTE os posts abaixo em um só, no endereço do primeiro (post ${d.alvoPostId}; o slug continua o dele). Os outros vão receber redirecionamento 301 para este. Aproveite o melhor de cada um, sem repetir, e cubra o que faltar.\n${base}\n\n## Posts que viram um só\n${m.textoAtual}`;
  return base;
}

export async function escreverArtigo(d: Decisao, m: Material, extra = ""): Promise<{ artigo: Artigo; problemas: Problema[] }> {
  const b = blog();
  const pedido = `${pedidoPorTipo(d, m)}${extra ? `\n\n${extra}` : ""}\n\n${blocoMaterial(m)}\n\n${ESTRUTURA_JSON}`;
  let artigo = await pedirJson<Artigo>({ etapa: `escrever:${d.tipo}`, sistema: sistemaRedator(), usuario: pedido, esforco: "high" });
  let problemas = await revisar(artigo, m, d);
  if (problemas.length) {
    registrar("info", `Revisão encontrou ${problemas.length} problema(s); corrigindo uma vez`);
    artigo = await pedirJson<Artigo>({
      etapa: `corrigir:${d.tipo}`,
      sistema: sistemaRedator(),
      usuario: `${pedido}\n\n## Sua versão anterior\n${JSON.stringify(artigo)}\n\n## Problemas encontrados na revisão (corrija todos, mantenha o resto)\n${problemas.map((p) => `- [${p.tipo}] ${p.texto}`).join("\n")}`,
      esforco: "high",
    });
    problemas = await revisar(artigo, m, d);
  }
  if (d.tipo === "atualizar" || d.tipo === "juntar") {
    const posts = await postsDoBlog();
    const alvo = posts.find((p) => p.id === d.alvoPostId);
    if (alvo) artigo.slug = alvo.slug; // o endereço nunca muda
  }
  return { artigo, problemas };
}

/** Revisão: checagens em código + uma segunda leitura da IA que compara cada afirmação com os fatos e as fontes. */
export async function revisar(a: Artigo, m: Material, d: Pick<Decisao, "pilar" | "tipo">): Promise<Problema[]> {
  const b = blog();
  const textoFontes = m.fontes.map((f) => f.texto).join("\n");
  const minimo = d.tipo === "noticia" ? 500 : d.pilar ? Math.round(b.regras.palavrasPilar * 0.85) : Math.round(b.regras.palavrasMinimas * 0.85);
  const problemas = [
    ...checarAfirmacoes(textoDoArtigo(a), textoFontes),
    ...checarSeo(a, minimo),
    ...(await checarLinks(a, m.urlsInternas, m.externosPermitidos)),
  ];
  const leitura = await pedirJson<{ problemas: { trecho: string; motivo: string }[] }>({
    etapa: "revisar",
    sistema: `Você é o revisor de fatos do blog ${b.site.nome}. Lê o artigo como um leitor desconfiado e procura só erros reais: afirmação que não está nos fatos permitidos nem nas fontes, número inventado, promessa, informação técnica errada ou desatualizada, link interno que não faz sentido no contexto, trecho que contradiz outro, e quebra das regras do negócio. Não reescreve estilo.\n\n${contextoDoNegocio()}`,
    usuario: `## Fontes lidas\n${m.fontes.map((f) => `### ${f.nome}\n${f.texto.slice(0, 5000)}`).join("\n\n") || "(nenhuma)"}\n\n## Artigo\n${JSON.stringify({ titulo: a.titulo, blocos: a.blocos, fontes: a.fontes })}\n\nResponda {"problemas":[{"trecho":"texto exato do artigo","motivo":"por que está errado e como corrigir"}]}. Lista vazia se não houver erro real.`,
    esforco: "high",
  });
  for (const p of leitura.problemas ?? []) problemas.push({ tipo: "fato", texto: `"${p.trecho.slice(0, 160)}": ${p.motivo}` });
  return problemas;
}

/** Página campeã: a IA só propõe acréscimos; o código confere que nada do texto antigo saiu. */
export async function escreverAcrescimos(d: Decisao, m: Material): Promise<{ acrescimos: Acrescimo[]; seo: { tituloSeo: string; metaDescricao: string; palavraChave: string }; problemas: Problema[] }> {
  const r = await pedirJson<{ acrescimos: Acrescimo[]; tituloSeo: string; metaDescricao: string; palavraChave: string }>({
    etapa: "acrescentar",
    sistema: sistemaRedator(),
    usuario: `Esta página já é CAMPEÃ no Google. Você NÃO pode tirar nem reescrever nada do que está lá. Proponha só ACRÉSCIMOS que ajudem a responder melhor as buscas reais abaixo: uma resposta rápida no topo (bloco "resumo"), passos que faltam, uma seção nova, perguntas frequentes, uma imagem.
Palavra-chave: "${d.palavra}". Motivo: ${d.motivo}

## Página atual
${m.textoAtual}

${blocoMaterial(m)}

Formato: {"acrescimos":[{"depoisDoTitulo":"texto EXATO de um subtítulo existente, ou inicio, ou antes-das-perguntas, ou fim","blocos":[...blocos no mesmo formato do artigo...]}],"tituloSeo":"até 60 caracteres","metaDescricao":"120 a 155 caracteres","palavraChave":"..."}

${ESTRUTURA_JSON}`,
    esforco: "high",
  });
  const comoArtigo: Artigo = {
    titulo: "",
    slug: "campea",
    tituloSeo: r.tituloSeo,
    metaDescricao: r.metaDescricao,
    palavraChave: r.palavraChave,
    resumo: "",
    capa: { etiqueta: "", titulo: "x", subtitulo: "", visual: { tipo: "lista", etiqueta: "", titulo: "" } },
    blocos: r.acrescimos.flatMap((x) => x.blocos),
    fontes: [],
  };
  const problemas = [
    ...checarAfirmacoes(textoDoArtigo(comoArtigo), m.fontes.map((f) => f.texto).join("\n")),
    ...(await checarLinks(comoArtigo, m.urlsInternas, m.externosPermitidos)),
  ].concat(r.tituloSeo.length > 60 ? [{ tipo: "seo", texto: "Título SEO com mais de 60 caracteres" } as Problema] : []);
  return { acrescimos: r.acrescimos, seo: { tituloSeo: r.tituloSeo, metaDescricao: r.metaDescricao, palavraChave: r.palavraChave }, problemas };
}

export { checarNadaSaiu };
