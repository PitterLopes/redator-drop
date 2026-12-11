// Uma vez por mês: pergunta a uma IA com busca na internet os temas do blog e anota se o blog aparece entre as fontes citadas.
// Serve para saber se as IAs (não só o Google) estão indicando os artigos. Custa cerca de meio centavo de dólar por pergunta.
import { ambiente, blog } from "../config.ts";
import { banco, registrar } from "../db.ts";
import { gastoDoMes, SemCreditos } from "../ia/openrouter.ts";

const MODELO_PADRAO = "perplexity/sonar";
const MAXIMO_PADRAO = 20;

export interface Citacao {
  mes: string;
  pergunta: string;
  citado: number;
  posicao: number | null;
  url_citada: string | null;
  fontes: string;
}

function dominio(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Perguntas do mês: as que você listou no blog.json e as pautas do que o sistema já publicou. */
export function perguntasDoMes(): string[] {
  const c = blog().citacoes;
  const publicadas = (banco().prepare("SELECT palavra FROM trabalhos WHERE status = 'publicado' AND tipo != 'noticia' ORDER BY id DESC").all() as { palavra: string }[]).map((r) => r.palavra);
  const vistas = new Set<string>();
  const saida: string[] = [];
  for (const p of [...(c?.perguntas ?? []), ...publicadas]) {
    const chave = p.trim().toLowerCase();
    if (!chave || vistas.has(chave)) continue;
    vistas.add(chave);
    saida.push(p.trim());
  }
  return saida.slice(0, c?.maximoPorMes ?? MAXIMO_PADRAO);
}

async function fontesCitadas(pergunta: string): Promise<{ urls: string[]; custo: number }> {
  const amb = ambiente();
  if (amb.falso) return { urls: ["https://outro.exemplo.com/guia/", `${blog().site.url}/artigo-de-teste/`], custo: 0 };
  const modelo = blog().citacoes?.modelo ?? MODELO_PADRAO;
  const resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${amb.openrouterChave}`, "Content-Type": "application/json", "X-Title": "Redator Drop" },
    body: JSON.stringify({ model: modelo, max_tokens: 600, usage: { include: true }, messages: [{ role: "user", content: pergunta }] }),
    signal: AbortSignal.timeout(120_000),
  });
  const json = (await resp.json()) as {
    choices?: { message?: { annotations?: { type?: string; url_citation?: { url?: string } }[] } }[];
    citations?: string[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
    error?: { message?: string; code?: number };
  };
  if (resp.status === 402 || json.error?.code === 402) throw new SemCreditos("A conta da OpenRouter está sem créditos (402).");
  if (!resp.ok || json.error) throw new Error(`OpenRouter ${resp.status}: ${json.error?.message ?? "erro"}`);
  const anotadas = (json.choices?.[0]?.message?.annotations ?? []).map((a) => a.url_citation?.url ?? "").filter(Boolean);
  const urls = [...new Set([...anotadas, ...(json.citations ?? [])])];
  const custo = json.usage?.cost ?? 0;
  banco()
    .prepare("INSERT INTO chamadas_ia (etapa, modelo, entrada, saida, custo_usd) VALUES ('citacoes', ?, ?, ?, ?)")
    .run(modelo, json.usage?.prompt_tokens ?? 0, json.usage?.completion_tokens ?? 0, custo);
  return { urls, custo };
}

/** Mede o mês atual. Devolve um resumo curto para o registro. */
export async function medirCitacoes(mes = new Date().toISOString().slice(0, 7)): Promise<string> {
  const amb = ambiente();
  if (blog().citacoes?.ativo === false) return "desligado";
  if (!amb.falso && !amb.openrouterChave) return "sem chave da OpenRouter";
  const perguntas = perguntasDoMes();
  if (!perguntas.length) return "sem perguntas";
  const meu = dominio(blog().site.url);
  let citadas = 0;
  let feitas = 0;
  for (const pergunta of perguntas) {
    if (!amb.falso && gastoDoMes() >= amb.tetoMensalUsd) break;
    try {
      const { urls } = await fontesCitadas(pergunta);
      const i = urls.findIndex((u) => dominio(u) === meu || dominio(u).endsWith(`.${meu}`));
      banco()
        .prepare("INSERT OR REPLACE INTO citacoes (mes, pergunta, citado, posicao, url_citada, fontes) VALUES (?, ?, ?, ?, ?, ?)")
        .run(mes, pergunta, i >= 0 ? 1 : 0, i >= 0 ? i + 1 : null, i >= 0 ? urls[i] : null, JSON.stringify(urls.slice(0, 12)));
      feitas++;
      if (i >= 0) citadas++;
    } catch (e) {
      if (e instanceof SemCreditos) throw e;
      registrar("aviso", `Citação por IA: a pergunta "${pergunta}" falhou: ${(e as Error).message}`);
    }
  }
  registrar("info", `Citação por IA (${mes}): o blog foi citado em ${citadas} de ${feitas} perguntas`);
  return `${citadas} de ${feitas}`;
}

export function citacoesDoMes(mes?: string): Citacao[] {
  const m = mes ?? ((banco().prepare("SELECT MAX(mes) AS m FROM citacoes").get() as { m: string | null }).m ?? "");
  return banco().prepare("SELECT mes, pergunta, citado, posicao, url_citada, fontes FROM citacoes WHERE mes = ? ORDER BY citado DESC, pergunta").all(m) as unknown as Citacao[];
}
