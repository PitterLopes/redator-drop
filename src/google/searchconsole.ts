// Search Console pela API, com uma conta de serviço do Google (só leitura). Sem biblioteca: assina o JWT com node:crypto.
import { createSign } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { ambiente } from "../config.ts";
import { banco, registrar } from "../db.ts";
import { linhasFalsas } from "./falso.ts";

interface ContaServico {
  client_email: string;
  private_key: string;
}

let token: { valor: string; vence: number } | null = null;

function b64url(x: Buffer | string): string {
  return Buffer.from(x).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function obterToken(): Promise<string> {
  if (token && token.vence > Date.now() + 60_000) return token.valor;
  const arquivo = ambiente().googleContaServico;
  if (!arquivo || !existsSync(arquivo)) throw new Error("Falta o arquivo da conta de serviço do Google (GOOGLE_CONTA_SERVICO_ARQUIVO no .env)");
  const conta = JSON.parse(readFileSync(arquivo, "utf8")) as ContaServico;
  const agora = Math.floor(Date.now() / 1000);
  const cabecalho = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const corpo = b64url(
    JSON.stringify({
      iss: conta.client_email,
      scope: "https://www.googleapis.com/auth/webmasters.readonly",
      aud: "https://oauth2.googleapis.com/token",
      iat: agora,
      exp: agora + 3600,
    }),
  );
  const assinatura = createSign("RSA-SHA256").update(`${cabecalho}.${corpo}`).sign(conta.private_key);
  const jwt = `${cabecalho}.${corpo}.${b64url(assinatura)}`;
  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  const j = (await resp.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!j.access_token) throw new Error(`Google recusou a conta de serviço: ${j.error_description ?? resp.status}`);
  token = { valor: j.access_token, vence: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return token.valor;
}

export interface Linha {
  dia: string;
  busca: string;
  pagina: string;
  cliques: number;
  impressoes: number;
  posicao: number;
}

/** Busca as linhas de um período (por dia, busca e página). */
export async function consultar(inicio: string, fim: string): Promise<Linha[]> {
  if (ambiente().falso) return linhasFalsas(inicio, fim);
  const propriedade = ambiente().gscPropriedade;
  if (!propriedade) throw new Error("Falta GSC_PROPRIEDADE no .env (ex.: sc-domain:seublog.com.br)");
  const linhas: Linha[] = [];
  for (let inicioLinha = 0; inicioLinha < 250_000; inicioLinha += 25_000) {
    const resp = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(propriedade)}/searchAnalytics/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await obterToken()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ startDate: inicio, endDate: fim, dimensions: ["date", "query", "page"], rowLimit: 25_000, startRow: inicioLinha, dataState: "final" }),
    });
    const j = (await resp.json()) as { rows?: { keys: string[]; clicks: number; impressions: number; position: number }[]; error?: { message: string } };
    if (j.error) throw new Error(`Search Console: ${j.error.message}`);
    const lote = j.rows ?? [];
    for (const r of lote) linhas.push({ dia: r.keys[0], busca: r.keys[1], pagina: r.keys[2], cliques: r.clicks, impressoes: r.impressions, posicao: r.position });
    if (lote.length < 25_000) break;
  }
  return linhas;
}

function dataIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Guarda no banco os últimos dias (o Search Console demora ~3 dias para fechar). */
export async function coletar(dias = 10): Promise<number> {
  const fim = new Date(Date.now() - 3 * 86400_000);
  const vazio = (banco().prepare("SELECT COUNT(*) AS n FROM metricas").get() as { n: number }).n === 0;
  const inicio = new Date(fim.getTime() - (vazio ? 480 : dias) * 86400_000); // primeira vez: 16 meses
  const linhas = await consultar(dataIso(inicio), dataIso(fim));
  const ins = banco().prepare(
    "INSERT INTO metricas (dia, busca, pagina, cliques, impressoes, posicao) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(dia, busca, pagina) DO UPDATE SET cliques = excluded.cliques, impressoes = excluded.impressoes, posicao = excluded.posicao",
  );
  banco().exec("BEGIN");
  try {
    for (const l of linhas) ins.run(l.dia, l.busca, l.pagina, l.cliques, l.impressoes, l.posicao);
    banco().exec("COMMIT");
  } catch (e) {
    banco().exec("ROLLBACK");
    throw e;
  }
  registrar("info", `Search Console: ${linhas.length} linhas de ${dataIso(inicio)} a ${dataIso(fim)}`);
  return linhas.length;
}

export interface ResumoBusca {
  busca: string;
  impressoes: number;
  cliques: number;
  posicao: number; // média ponderada pelas impressões
  paginas: { pagina: string; impressoes: number; posicao: number }[];
}

/** Buscas dos últimos N dias, com as páginas que aparecem para cada uma. */
export function resumoBuscas(dias = 28, minImpressoes = 1): ResumoBusca[] {
  const linhas = banco()
    .prepare(
      `SELECT busca, pagina, SUM(impressoes) AS imp, SUM(cliques) AS cli, SUM(posicao * impressoes) / MAX(SUM(impressoes), 1) AS pos
       FROM metricas WHERE dia >= date((SELECT MAX(dia) FROM metricas), ?) GROUP BY busca, pagina`,
    )
    .all(`-${dias} days`) as { busca: string; pagina: string; imp: number; cli: number; pos: number }[];
  const mapa = new Map<string, ResumoBusca>();
  for (const l of linhas) {
    const r = mapa.get(l.busca) ?? { busca: l.busca, impressoes: 0, cliques: 0, posicao: 0, paginas: [] };
    r.posicao = (r.posicao * r.impressoes + l.pos * l.imp) / Math.max(r.impressoes + l.imp, 1);
    r.impressoes += l.imp;
    r.cliques += l.cli;
    r.paginas.push({ pagina: l.pagina, impressoes: l.imp, posicao: l.pos });
    mapa.set(l.busca, r);
  }
  return [...mapa.values()].filter((r) => r.impressoes >= minImpressoes).sort((a, b) => b.impressoes - a.impressoes);
}

export interface ResumoPagina {
  pagina: string;
  cliques: number;
  impressoes: number;
  posicao: number;
}

export function resumoPaginas(dias = 28, ate?: string): ResumoPagina[] {
  const fim = ate ?? (banco().prepare("SELECT MAX(dia) AS d FROM metricas").get() as { d: string | null }).d;
  if (!fim) return [];
  return banco()
    .prepare(
      `SELECT pagina, SUM(cliques) AS cliques, SUM(impressoes) AS impressoes, SUM(posicao * impressoes) / MAX(SUM(impressoes), 1) AS posicao
       FROM metricas WHERE dia > date(?, ?) AND dia <= ? GROUP BY pagina ORDER BY cliques DESC, impressoes DESC`,
    )
    .all(fim, `-${dias} days`, fim) as unknown as ResumoPagina[];
}

/** Desempenho de uma página numa busca, em 28 dias até uma data. */
export function desempenho(pagina: string, busca: string | null, ate: string): { cliques: number; impressoes: number; posicao: number } {
  const r = banco()
    .prepare(
      `SELECT COALESCE(SUM(cliques),0) AS cliques, COALESCE(SUM(impressoes),0) AS impressoes,
              COALESCE(SUM(posicao * impressoes) / MAX(SUM(impressoes), 1), 0) AS posicao
       FROM metricas WHERE pagina = ? AND (? IS NULL OR busca = ?) AND dia > date(?, '-28 days') AND dia <= ?`,
    )
    .get(pagina, busca, busca, ate, ate) as { cliques: number; impressoes: number; posicao: number };
  return r;
}

export function ultimoDiaMedido(): string | null {
  return (banco().prepare("SELECT MAX(dia) AS d FROM metricas").get() as { d: string | null }).d;
}

export function avisarSemDados(): void {
  registrar("aviso", "Ainda não há dados do Search Console no banco. Rode: npm run medir");
}
