// Escreve o artigo (novo, atualização, fusão ou notícia), revisa com uma segunda leitura e corrige uma vez.
import { blog } from "../config.ts";
import { registrar } from "../db.ts";
import { htmlParaTexto, textoDoArtigo, type Acrescimo, type Artigo } from "../artigo.ts";
import { pedirJson } from "../ia/openrouter.ts";
import { ESTRUTURA_JSON, contextoDoNegocio, sistemaRedator } from "../ia/instrucoes.ts";
import { pesquisarVariacoes } from "../google/sugestoes.ts";
import { resumoBuscas } from "../google/searchconsole.ts";
import { lerTexto, listaDePosts, parecidos, postsDoBlog, resumoDosPosts } from "./contexto.ts";
import { checarRepeticao, checarAfirmacoes, checarLinks, checarNadaSaiu, checarSeo, type Problema } from "./checar.ts";
import type { Decisao } from "./escolher.ts";

export interface Material {
  buscas: string;
  variacoes: string[];
  postsRelacionados: string;
  urlsInternas: Set<string>;
  fontes: { nome: string; url: string; texto: string }[];
  textoAtual?: string; // atualizar/acrescentar/juntar: o que já está no ar
  textoAlvo?: string; // só o texto do post principal (a campeã, no acrescentar)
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
  let textoAlvo: string | undefined;
  if (d.alvoPostId) {
    const ids = [d.alvoPostId, ...(d.juntarPostIds ?? [])];
    const todos = await postsDoBlog();
    textoAtual = ids
      .map((id) => todos.find((p) => p.id === id))
      .filter(Boolean)
      .map((p) => `### Post ${p!.id}: ${htmlParaTexto(p!.title.raw ?? p!.title.rendered)} (${p!.link})\n${htmlParaTexto(p!.content.raw ?? p!.content.rendered).slice(0, 20000)}`)
      .join("\n\n");
    const alvo = todos.find((p) => p.id === d.alvoPostId);
    if (alvo) textoAlvo = htmlParaTexto(alvo.content.raw ?? alvo.content.rendered);
  }
  return {
    buscas,
    variacoes,
    postsRelacionados: listaDePosts(rel),
    urlsInternas: new Set(posts.map((p) => p.url)),
    fontes,
    textoAtual,
    textoAlvo,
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
    usuario: `A página principal abaixo já é CAMPEÃ no Google. Você NÃO pode tirar nem reescrever nada do que está lá. Proponha só ACRÉSCIMOS que ajudem a responder melhor as buscas reais abaixo.
Antes de escrever, leia a página inteira e veja o que ela JÁ cobre. Não repita nada que já está lá, nem com outras palavras: se ela já tem resposta rápida no topo, não crie outra; se já explica um método, não explique de novo. Acrescente só o que FALTA: uma dúvida das buscas que ela não responde, um passo que falta, uma pergunta frequente nova, uma imagem que explique algo.
Se a página já responde tudo, devolva "acrescimos": [] (não acrescentar nada é uma resposta boa).
Palavra-chave: "${d.palavra}". Motivo: ${d.motivo}
${(d.juntarPostIds ?? []).length ? `\nOs outros posts listados vão receber redirecionamento 301 para a página principal. Use deles só o que for útil e ainda não estiver na principal.\n` : ""}
## Página principal (campeã), post ${d.alvoPostId}
${m.textoAlvo ?? m.textoAtual}
${(d.juntarPostIds ?? []).length ? `\n## Posts que serão redirecionados para ela\n${m.textoAtual}\n` : ""}
${blocoMaterial(m)}

Formato: {"acrescimos":[{"depoisDoTitulo":"texto EXATO de um subtítulo existente, ou inicio, ou antes-das-perguntas, ou fim","blocos":[...blocos no mesmo formato do artigo...]}],"tituloSeo":"até 60 caracteres","metaDescricao":"120 a 155 caracteres","palavraChave":"..."}

${ESTRUTURA_JSON}`,
    esforco: "high",
  });
  // Acréscimo que repete a página sai do plano (não bloqueia): o resto segue, e "nada a acrescentar" também é válido.
  const repetidos = await revisarRepeticao(r.acrescimos, m.textoAlvo ?? m.textoAtual ?? "");
  if (repetidos.size) {
    registrar("info", `${repetidos.size} acréscimo(s) repetiam a página e saíram: ${[...repetidos.values()].join(" | ").slice(0, 400)}`);
    r.acrescimos = r.acrescimos.filter((_, i) => !repetidos.has(i + 1));
  }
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
    ...checarRepeticao(textoDoArtigo(comoArtigo), m.textoAlvo ?? m.textoAtual ?? ""),
  ].concat(r.tituloSeo.length > 60 ? [{ tipo: "seo", texto: "Título SEO com mais de 60 caracteres" } as Problema] : []);
  return { acrescimos: r.acrescimos, seo: { tituloSeo: r.tituloSeo, metaDescricao: r.metaDescricao, palavraChave: r.palavraChave }, problemas };
}

/** Segunda leitura (IA rápida): algum acréscimo repete uma ideia que a página já explica? */
async function revisarRepeticao(acrescimos: Acrescimo[], textoAtual: string): Promise<Map<number, string>> {
  if (!acrescimos.length) return new Map();
  const lista = acrescimos
    .map((a, i) => `### Acréscimo ${i + 1} (entra em: ${a.depoisDoTitulo})\n${textoDoArtigo({ blocos: a.blocos })}`)
    .join("\n\n");
  try {
    const r = await pedirJson<{ repetidos: { acrescimo: number; ideia: string }[] }>({
      etapa: "repeticao",
      rapido: true,
      sistema: "Você confere textos com atenção e responde só em JSON.",
      usuario: `Compare os acréscimos com a página atual. Um acréscimo REPETE quando explica de novo uma ideia, um método, um passo ou uma resposta que a página já tem, mesmo com outras palavras. Detalhe novo de verdade não conta como repetição.

## Página atual
${textoAtual.slice(0, 30000)}

## Acréscimos propostos
${lista}

Responda: {"repetidos":[{"acrescimo":1,"ideia":"o que já está na página, em poucas palavras"}]} (lista vazia se nada se repete).`,
    });
    return new Map((r.repetidos ?? []).map((x) => [Number(x.acrescimo), x.ideia] as [number, string]));
  } catch (e) {
    // Sem a conferência, não dá para garantir que não repete: barra tudo e deixa só os redirecionamentos.
    registrar("aviso", `Conferência de repetição não rodou (${(e as Error).message}); os acréscimos ficam de fora`);
    return new Map(acrescimos.map((_, i) => [i + 1, "conferência não rodou"] as [number, string]));
  }
}

export { checarNadaSaiu };
