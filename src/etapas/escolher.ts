// Escolhe a pauta da semana pela demanda: buscas em que o blog já aparece sem página forte, e a fila do blog.json.
// Os dados e as regras ficam no código; a IA decide entre os candidatos e explica.
import { blog } from "../config.ts";
import { banco, gravarEstado, lerEstado, registrar } from "../db.ts";
import { pedirJson } from "../ia/openrouter.ts";
import { contextoDoNegocio } from "../ia/instrucoes.ts";
import { resumoBuscas, resumoPaginas } from "../google/searchconsole.ts";
import { campeas as paginasCampeas, normalizarUrl, parecidos, resumoDosPosts, type PostResumo } from "./contexto.ts";

export interface Decisao {
  palavra: string;
  tipo: "novo" | "atualizar" | "acrescentar" | "juntar" | "noticia";
  alvoPostId: number | null; // atualizar/acrescentar: o post; juntar: a página principal
  juntarPostIds: number[]; // juntar: os posts que recebem 301 e vão para o lixo
  pilar: boolean;
  motivo: string;
  buscasRelacionadas: string[];
}

interface Candidato {
  palavra: string;
  origem: "search-console" | "fila";
  impressoes: number;
  posicao: number;
  paginas: { url: string; impressoes: number; posicao: number }[];
  nota?: string;
}

/** Pautas que o próprio sistema agenda (ex.: rever uma notícia depois do prazo dela). */
export function pautasExtras(): { palavra: string; nota: string }[] {
  try {
    return JSON.parse(lerEstado("pautas_extras", "[]")) as { palavra: string; nota: string }[];
  } catch {
    return [];
  }
}

export function agendarPauta(palavra: string, nota: string): void {
  const lista = pautasExtras().filter((p) => p.palavra !== palavra);
  lista.unshift({ palavra, nota });
  gravarEstado("pautas_extras", JSON.stringify(lista.slice(0, 20)));
}

/** Já trabalhado nos últimos 90 dias? */
function jaFeito(palavra: string): boolean {
  const r = banco()
    .prepare("SELECT COUNT(*) AS n FROM trabalhos WHERE lower(palavra) = lower(?) AND status IN ('publicado','aguardando','aprovado','preparando') AND criado_em >= datetime('now','-90 days')")
    .get(palavra) as { n: number };
  return r.n > 0;
}

export function fusoesNaSemana(): number {
  return (banco().prepare("SELECT COUNT(*) AS n FROM trabalhos WHERE (tipo = 'juntar' OR (tipo = 'acrescentar' AND COALESCE(json_array_length(json_extract(plano, '$.decisao.juntarPostIds')), 0) > 0)) AND status IN ('publicado','aprovado','aguardando') AND criado_em >= datetime('now','-7 days')").get() as { n: number }).n;
}

export function candidatos(): Candidato[] {
  const b = blog();
  const lista: Candidato[] = [];
  const foco = b.temas.foco.map((t) => t.toLowerCase());
  const evitar = b.temas.evitar.map((t) => t.toLowerCase());
  for (const r of resumoBuscas(28, b.regras.impressoesMinimas)) {
    const q = r.busca.toLowerCase();
    if (evitar.some((e) => q.includes(e))) continue;
    if (foco.length && !foco.some((f) => f.split(" ").some((w) => w.length > 3 && q.includes(w)))) continue;
    if (r.posicao < 4) continue; // já está no topo
    if (r.posicao > 60) continue; // longe demais para mexer com segurança agora
    lista.push({
      palavra: r.busca,
      origem: "search-console",
      impressoes: r.impressoes,
      posicao: Math.round(r.posicao * 10) / 10,
      paginas: r.paginas.sort((a, b2) => b2.impressoes - a.impressoes).slice(0, 4).map((p) => ({ url: normalizarUrl(p.pagina), impressoes: p.impressoes, posicao: Math.round(p.posicao * 10) / 10 })),
    });
    if (lista.length >= 25) break;
  }
  for (const p of pautasExtras()) lista.push({ palavra: p.palavra, origem: "fila", impressoes: 0, posicao: 0, paginas: [], nota: p.nota });
  for (const p of b.pautas) lista.push({ palavra: p.palavra, origem: "fila", impressoes: 0, posicao: 0, paginas: [], nota: [p.tipo, p.nota].filter(Boolean).join(" - ") });
  return lista.filter((c) => !jaFeito(c.palavra));
}

export async function escolherPauta(): Promise<Decisao | null> {
  const b = blog();
  const cands = candidatos();
  if (!cands.length) {
    registrar("aviso", "Nenhuma pauta com demanda nesta semana (sem dados do Search Console e fila vazia)");
    return null;
  }
  const posts = await resumoDosPosts();
  const campeas = paginasCampeas();
  const relacionados = new Map<number, PostResumo>();
  for (const c of cands.slice(0, 20)) for (const p of parecidos(c.palavra, posts, 5)) relacionados.set(p.id, p);
  const podeJuntar = b.regras.maxFusoesPorSemana > fusoesNaSemana();

  const usuario = `Escolha UMA pauta para esta semana.

## Candidatos (busca, origem, impressões e posição média em 28 dias, páginas do blog que aparecem)
${cands
  .slice(0, 30)
  .map((c) => `- "${c.palavra}" | ${c.origem}${c.nota ? ` (${c.nota})` : ""} | ${c.impressoes} impressões | posição ${c.posicao || "-"} | páginas: ${c.paginas.map((p) => `${p.url} (${p.impressoes} imp., pos. ${p.posicao})`).join("; ") || "nenhuma"}`)
  .join("\n")}

## Posts do blog parecidos com os candidatos (id | título | endereço | desempenho 28 dias)
${[...relacionados.values()].map((p) => `- ${p.id} | ${p.titulo} | ${p.url} | ${p.cliques28} cliques, ${p.impressoes28} impressões${campeas.has(p.url) ? " | CAMPEÃ" : ""}`).join("\n") || "- (nenhum)"}

## Regras de decisão
- Prefira demanda comprovada: buscas do Search Console com muitas impressões e posição entre 8 e 40 rendem mais rápido. A fila do blog.json vale quando não há candidato melhor.
- "novo": nenhum post trata do assunto.
- "atualizar": já existe UM post que trata do assunto (reescreve no mesmo endereço). Use o id dele em alvoPostId.
- "acrescentar": o post que trata do assunto é CAMPEÃ (traz muitos cliques). Só acréscimos; nunca reescrever.
- "juntar": dois ou mais posts disputam a mesma busca. A página principal (alvoPostId) é a que tem mais impressões para essa busca; os outros vão em juntarPostIds.${podeJuntar ? "" : " NÃO é permitido juntar nesta semana (limite atingido)."}
- Assuntos fora do foco do blog (${b.temas.foco.join(", ")}) ou da lista de evitar (${b.temas.evitar.join(", ") || "nenhum"}) não entram.
- pilar = true quando a busca é ampla e merece um guia completo (mais de ${b.regras.palavrasPilar} palavras).

Responda em JSON: {"palavra":"...","tipo":"novo|atualizar|acrescentar|juntar","alvoPostId":123 ou null,"juntarPostIds":[],"pilar":false,"motivo":"2 ou 3 frases com os números que justificam","buscasRelacionadas":["outras buscas da lista que o mesmo artigo deve cobrir"]}`;

  const d = await pedirJson<Decisao>({
    etapa: "escolher",
    sistema: `Você é o editor-chefe de SEO do blog ${b.site.nome}. Decide a pauta da semana com base em dados, sem achismo.\n\n${contextoDoNegocio()}`,
    usuario,
    esforco: "high",
  });

  // As regras valem mesmo se a IA errar.
  const porId = new Map(posts.map((p) => [p.id, p]));
  if (d.alvoPostId && !porId.has(d.alvoPostId)) d.alvoPostId = null;
  d.juntarPostIds = (d.juntarPostIds ?? []).filter((id) => porId.has(id) && id !== d.alvoPostId);
  if (d.tipo === "juntar" && (!podeJuntar || !d.alvoPostId || !d.juntarPostIds.length)) d.tipo = d.alvoPostId ? "atualizar" : "novo";
  if ((d.tipo === "atualizar" || d.tipo === "acrescentar") && !d.alvoPostId) d.tipo = "novo";
  const alvo = d.alvoPostId ? porId.get(d.alvoPostId) : undefined;
  if (alvo && campeas.has(alvo.url) && d.tipo !== "novo") d.tipo = "acrescentar";
  if (d.tipo === "juntar" && d.juntarPostIds.some((id) => campeas.has(porId.get(id)!.url))) {
    // uma campeã nunca vai para o lixo
    d.juntarPostIds = d.juntarPostIds.filter((id) => !campeas.has(porId.get(id)!.url));
    if (!d.juntarPostIds.length) d.tipo = alvo && campeas.has(alvo.url) ? "acrescentar" : "atualizar";
  }
  registrar("info", `Pauta escolhida: "${d.palavra}" (${d.tipo}). ${d.motivo}`);
  return d;
}
