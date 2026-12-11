// O que a IA precisa saber antes de escrever: posts que já existem, desempenho deles e o texto das fontes.
import { ambiente, blog } from "../config.ts";
import { htmlParaTexto } from "../artigo.ts";
import { wp, type Post } from "../wordpress/cliente.ts";
import { resumoPaginas } from "../google/searchconsole.ts";

export interface PostResumo {
  id: number;
  titulo: string;
  url: string;
  slug: string;
  cliques28: number;
  impressoes28: number;
}

let cachePosts: { em: number; posts: Post[] } | null = null;

export async function postsDoBlog(forcar = false): Promise<Post[]> {
  if (!forcar && cachePosts && Date.now() - cachePosts.em < 10 * 60_000) return cachePosts.posts;
  const posts = await wp().listarPosts();
  cachePosts = { em: Date.now(), posts };
  return posts;
}

export function limparCachePosts(): void {
  cachePosts = null;
}

export function normalizarUrl(u: string): string {
  try {
    const x = new URL(u);
    return `${x.origin}${x.pathname}`.replace(/\/?$/, "/");
  } catch {
    return u;
  }
}

export async function resumoDosPosts(): Promise<PostResumo[]> {
  const posts = await postsDoBlog();
  const desempenho = new Map(resumoPaginas(28).map((p) => [normalizarUrl(p.pagina), p]));
  return posts.map((p) => {
    const d = desempenho.get(normalizarUrl(p.link));
    return {
      id: p.id,
      titulo: htmlParaTexto(p.title.raw ?? p.title.rendered),
      url: normalizarUrl(p.link),
      slug: p.slug,
      cliques28: d?.cliques ?? 0,
      impressoes28: d?.impressoes ?? 0,
    };
  });
}

function palavras(t: string): Set<string> {
  const vazias = new Set(["de", "da", "do", "das", "dos", "para", "com", "no", "na", "em", "e", "o", "a", "os", "as", "um", "uma", "como", "que", "por", "seu", "sua"]);
  return new Set(
    t
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !vazias.has(w)),
  );
}

/** Posts parecidos com um assunto (palavras em comum no título e no endereço). */
export function parecidos(assunto: string, posts: PostResumo[], quantos = 12): PostResumo[] {
  const alvo = palavras(assunto);
  return posts
    .map((p) => {
      const w = palavras(p.titulo + " " + p.slug.replace(/-/g, " "));
      let comum = 0;
      for (const x of alvo) if (w.has(x)) comum++;
      return { p, nota: comum / Math.max(alvo.size, 1) + Math.min(p.impressoes28, 5000) / 50000 };
    })
    .filter((x) => x.nota > 0.2)
    .sort((a, b) => b.nota - a.nota)
    .slice(0, quantos)
    .map((x) => x.p);
}

/** Lê o texto de uma página pública (fonte oficial, notícia). */
export async function lerTexto(url: string, limite = 15000): Promise<string> {
  if (ambiente().falso) return `Texto simulado da fonte ${url}. O limite é de até 4 aparelhos conectados.`;
  try {
    const resp = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 RedatorDrop", "Accept-Language": blog().site.idioma }, signal: AbortSignal.timeout(30_000) });
    if (!resp.ok) return "";
    return htmlParaTexto(await resp.text()).slice(0, limite);
  } catch {
    return "";
  }
}

export function listaDePosts(posts: PostResumo[]): string {
  return posts.map((p) => `- ${p.titulo} | ${p.url} | ${p.cliques28} cliques e ${p.impressoes28} impressões em 28 dias`).join("\n");
}

/**
 * Páginas campeãs: as que mais trazem visitas. Nelas o Redator Drop só acrescenta texto, nunca reescreve
 * nem manda para o lixo. Atenção: o Search Console esconde parte das buscas (as raras), então os cliques
 * contados aqui ficam abaixo do relatório "Páginas" do Search Console. Por isso, além do limite fixo,
 * vale a regra relativa: a página do topo e qualquer página com 20% ou mais dos cliques do blog são campeãs.
 * Endereços em regras.paginasCampeas são sempre campeões.
 */
export function campeas(): Set<string> {
  const r = blog().regras;
  const paginas = resumoPaginas(30);
  const total = paginas.reduce((t, p) => t + p.cliques, 0);
  const saida = new Set<string>((r.paginasCampeas ?? []).map(normalizarUrl));
  paginas.forEach((p, i) => {
    const relativa = p.cliques >= 5 && (i === 0 || p.cliques >= total * 0.2);
    if (p.cliques >= r.campeaCliquesMes || relativa) saida.add(normalizarUrl(p.pagina));
  });
  return saida;
}
