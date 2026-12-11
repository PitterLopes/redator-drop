// Checagens em código antes de qualquer coisa pública. Se algo falhar, nada sai.
import { blog } from "../config.ts";
import { contarPalavras, linksDoTexto, textoDoArtigo, type Artigo, type Bloco } from "../artigo.ts";
import { linkResponde } from "../wordpress/cliente.ts";

export interface Problema {
  tipo: "fato" | "proibido" | "seo" | "link" | "estrutura";
  texto: string;
}

const SUPERLATIVOS = [
  /\bo melhor\b/i,
  /\ba melhor\b/i,
  /\bos melhores\b/i,
  /\bl[ií]der (de|do|no) mercado\b/i,
  /\bn[uú]mero 1\b/i,
  /\bgarantid[oa]s?\b/i,
  /\b100\s?%/i,
  /\brevolucion[aá]ri[oa]\b/i,
  /\bincompar[aá]vel\b/i,
];

function normalizar(t: string): string {
  return t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/**
 * Afirmações: preços e percentuais só podem aparecer se estiverem nos fatos verificados ou no texto das fontes lidas;
 * frases proibidas e superlativos nunca.
 */
export function checarAfirmacoes(texto: string, textoFontes: string): Problema[] {
  const b = blog();
  const problemas: Problema[] = [];
  const base = normalizar(b.fatos.verificados.join(" ") + " " + textoFontes);
  const t = normalizar(texto);
  for (const f of b.proibicoes.frases) {
    if (t.includes(normalizar(f))) problemas.push({ tipo: "proibido", texto: `Frase proibida: "${f}"` });
  }
  for (const r of SUPERLATIVOS) {
    const m = texto.match(r);
    if (m) problemas.push({ tipo: "proibido", texto: `Superlativo ou promessa: "${m[0]}"` });
  }
  for (const m of texto.matchAll(/R\$\s?\d[\d.,]*/g)) {
    const valor = normalizar(m[0]).replace(/\s/g, "");
    if (!base.replace(/\s/g, "").includes(valor)) problemas.push({ tipo: "fato", texto: `Preço que não está nos fatos nem nas fontes: "${m[0]}"` });
  }
  for (const m of texto.matchAll(/\b\d{1,3}(?:[.,]\d+)?\s?%/g)) {
    const valor = m[0].replace(/\s/g, "");
    if (!base.replace(/\s/g, "").includes(valor)) problemas.push({ tipo: "fato", texto: `Percentual sem fonte: "${m[0]}"` });
  }
  return problemas;
}

export function checarSeo(a: Artigo, minimoPalavras: number): Problema[] {
  const p: Problema[] = [];
  if (!a.tituloSeo || a.tituloSeo.length > 60) p.push({ tipo: "seo", texto: `Título SEO com ${a.tituloSeo?.length ?? 0} caracteres (máximo 60)` });
  if (!a.metaDescricao || a.metaDescricao.length > 155 || a.metaDescricao.length < 110)
    p.push({ tipo: "seo", texto: `Meta descrição com ${a.metaDescricao?.length ?? 0} caracteres (entre 110 e 155)` });
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.slug)) p.push({ tipo: "seo", texto: `Endereço (slug) fora do padrão: ${a.slug}` });
  const kw = normalizar(a.palavraChave);
  const primeiro = a.blocos.find((x) => x.tipo === "paragrafo") as Extract<Bloco, { tipo: "paragrafo" }> | undefined;
  if (!normalizar(a.titulo).includes(kw.split(" ")[0]) && !normalizar(primeiro?.texto ?? "").includes(kw))
    p.push({ tipo: "seo", texto: "A palavra-chave não aparece no título nem no primeiro parágrafo" });
  const palavras = contarPalavras(textoDoArtigo(a));
  if (palavras < minimoPalavras) p.push({ tipo: "estrutura", texto: `Artigo com ${palavras} palavras (mínimo ${minimoPalavras})` });
  const imagens = a.blocos.filter((x) => x.tipo === "imagem") as Extract<Bloco, { tipo: "imagem" }>[];
  for (const i of imagens) if (!i.alt || i.alt.length < 15) p.push({ tipo: "seo", texto: `Imagem "${i.chave}" sem texto alternativo descritivo` });
  const chaves = new Set<string>();
  for (const i of imagens) {
    if (chaves.has(i.chave)) p.push({ tipo: "estrutura", texto: `Duas imagens com a mesma chave: ${i.chave}` });
    chaves.add(i.chave);
  }
  if (!a.blocos.some((x) => x.tipo === "faq")) p.push({ tipo: "estrutura", texto: "Falta a seção de perguntas frequentes" });
  if (!a.capa?.titulo) p.push({ tipo: "estrutura", texto: "Falta a capa" });
  return p;
}

/**
 * Links: internos só para posts que existem; externos só para fontes oficiais, fontes da notícia ou o próprio site;
 * todos precisam responder.
 */
export async function checarLinks(a: Artigo, urlsInternas: Set<string>, externosPermitidos: string[]): Promise<Problema[]> {
  const p: Problema[] = [];
  const site = new URL(blog().site.url).host;
  const permitidos = new Set(externosPermitidos.map((u) => new URL(u).host));
  for (const f of blog().fontesOficiais) permitidos.add(new URL(f.url).host);
  const todos = [...new Set([...linksDoTexto(textoDoArtigo(a)), ...a.fontes.map((f) => f.url)])];
  for (const url of todos) {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      p.push({ tipo: "link", texto: `Link inválido: ${url}` });
      continue;
    }
    if (u.host === site) {
      const limpo = `${u.origin}${u.pathname}`.replace(/\/?$/, "/");
      if (!urlsInternas.has(limpo)) p.push({ tipo: "link", texto: `Link interno para página que não existe: ${url}` });
      continue;
    }
    if (![...permitidos].some((h) => u.host === h || u.host.endsWith("." + h))) {
      p.push({ tipo: "link", texto: `Link externo fora das fontes permitidas: ${url}` });
      continue;
    }
    const status = await linkResponde(url);
    if (status !== 200) p.push({ tipo: "link", texto: `Link não responde (${status || "sem resposta"}): ${url}` });
  }
  return p;
}

/**
 * Acréscimo que repete a página: frase a frase, conta quantas sequências de 4 palavras já existem no texto atual.
 * Frase com 60% ou mais das sequências já na página conta como repetida. Mais de 30% de frases repetidas barra.
 */
export function checarRepeticao(textoNovo: string, textoAtual: string): Problema[] {
  const palavras = (t: string) => normalizar(t).replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
  const seq = (w: string[]) => { const s = new Set<string>(); for (let i = 0; i + 4 <= w.length; i++) s.add(w.slice(i, i + 4).join(" ")); return s; };
  const daPagina = seq(palavras(textoAtual));
  const frases = textoNovo.split(/(?<=[.!?:])\s+/).map(palavras).filter((w) => w.length >= 8);
  if (!frases.length) return [];
  const repetidas = frases.filter((w) => { const s = [...seq(w)]; return s.filter((x) => daPagina.has(x)).length / s.length >= 0.6; });
  return repetidas.length / frases.length > 0.3
    ? [{ tipo: "estrutura", texto: `${repetidas.length} de ${frases.length} frases dos acréscimos repetem o que a página já diz. Acrescente só o que falta.` }]
    : [];
}

/** Acréscimos numa página que já traz clientes: todo o texto antigo continua lá. */
export function checarNadaSaiu(textoAntes: string, textoDepois: string): Problema[] {
  const frases = textoAntes
    .split(/(?<=[.!?:])\s+/)
    .map((f) => normalizar(f).replace(/\s+/g, " ").trim())
    .filter((f) => f.length > 40);
  const depois = normalizar(textoDepois).replace(/\s+/g, " ");
  const sumiram = frases.filter((f) => !depois.includes(f));
  return sumiram.length ? [{ tipo: "estrutura", texto: `${sumiram.length} trecho(s) do texto antigo sumiram (a página campeã só recebe acréscimos)` }] : [];
}
