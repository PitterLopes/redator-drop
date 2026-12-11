// Chamadas de IA pela OpenRouter, com teto de gasto do mês, custo registrado e modelo de reserva.
import { ambiente } from "../config.ts";
import { banco, registrar } from "../db.ts";
import { respostaFalsa } from "./falso.ts";

export class TetoAtingido extends Error {}

export interface Pedido {
  etapa: string;
  sistema: string;
  usuario: string;
  rapido?: boolean; // tarefa simples: modelo barato
  maxTokens?: number;
  esforco?: "low" | "medium" | "high";
}

export function gastoDoMes(): number {
  const r = banco()
    .prepare("SELECT COALESCE(SUM(custo_usd), 0) AS total FROM chamadas_ia WHERE em >= date('now', 'start of month')")
    .get() as { total: number };
  return r.total;
}

async function chamar(modelo: string, p: Pedido): Promise<{ texto: string; entrada: number; saida: number; custo: number }> {
  const amb = ambiente();
  const corpo: Record<string, unknown> = {
    model: modelo,
    max_tokens: p.maxTokens ?? (p.rapido ? 4000 : 32000),
    messages: [
      { role: "system", content: p.sistema },
      { role: "user", content: p.usuario },
    ],
    usage: { include: true },
  };
  if (!p.rapido) corpo.reasoning = { effort: p.esforco ?? "high" };
  const resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${amb.openrouterChave}`,
      "Content-Type": "application/json",
      "X-Title": "Redator Drop",
    },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(15 * 60 * 1000),
  });
  const json = (await resp.json()) as {
    choices?: { message?: { content?: string }; finish_reason?: string }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
    error?: { message?: string };
  };
  if (resp.status === 402 || (json.error as { code?: number } | undefined)?.code === 402)
    throw new SemCreditos(`A conta da OpenRouter está sem créditos (402): coloque créditos em openrouter.ai/settings/credits. ${json.error?.message ?? ""}`.trim());
  if (!resp.ok || json.error) throw new Error(`OpenRouter ${resp.status}: ${json.error?.message ?? "erro"}`);
  const escolha = json.choices?.[0];
  const texto = escolha?.message?.content ?? "";
  if (!texto.trim()) throw new Error(`OpenRouter devolveu resposta vazia (${escolha?.finish_reason ?? "?"})`);
  if (escolha?.finish_reason === "length") throw new Error("A resposta foi cortada pelo limite de tamanho");
  return {
    texto,
    entrada: json.usage?.prompt_tokens ?? 0,
    saida: json.usage?.completion_tokens ?? 0,
    custo: json.usage?.cost ?? 0,
  };
}

/** Pede um texto ao modelo. Usa o modelo de reserva se o principal falhar. */
/** Falta de saldo na OpenRouter: tentar de novo ou trocar de modelo não resolve. */
export class SemCreditos extends Error {}

export async function pedirTexto(p: Pedido): Promise<string> {
  const amb = ambiente();
  if (amb.falso) return respostaFalsa(p.etapa, p.usuario);
  if (!amb.openrouterChave) throw new Error("Falta OPENROUTER_API_KEY no .env");
  if (gastoDoMes() >= amb.tetoMensalUsd) throw new TetoAtingido(`O gasto de IA do mês chegou ao teto de US$ ${amb.tetoMensalUsd}`);
  const principal = p.rapido ? amb.modeloRapido : amb.modeloEscrita;
  const modelos = p.rapido ? [principal] : [principal, amb.modeloReserva];
  let ultimoErro: unknown;
  for (const modelo of modelos) {
    for (let tentativa = 1; tentativa <= 2; tentativa++) {
      try {
        const r = await chamar(modelo, p);
        banco()
          .prepare("INSERT INTO chamadas_ia (etapa, modelo, entrada, saida, custo_usd) VALUES (?, ?, ?, ?, ?)")
          .run(p.etapa, modelo, r.entrada, r.saida, r.custo);
        return r.texto;
      } catch (e) {
        ultimoErro = e;
        if (e instanceof SemCreditos) throw e;
        registrar("aviso", `IA ${modelo} (${p.etapa}) falhou na tentativa ${tentativa}: ${(e as Error).message}`);
        await new Promise((ok) => setTimeout(ok, 5000 * tentativa));
      }
    }
  }
  throw ultimoErro instanceof Error ? ultimoErro : new Error(String(ultimoErro));
}

/** Pede um JSON. Tira o JSON de dentro da resposta e, se vier quebrado, pede de novo uma vez. */
export async function pedirJson<T>(p: Pedido): Promise<T> {
  const instrucao = "\n\nResponda só com um objeto JSON válido, sem texto antes ou depois e sem blocos de código.";
  let texto = await pedirTexto({ ...p, sistema: p.sistema + instrucao });
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      return extrairJson<T>(texto);
    } catch (e) {
      if (tentativa === 1) throw e;
      texto = await pedirTexto({
        ...p,
        etapa: p.etapa + ":conserto",
        sistema: p.sistema + instrucao,
        usuario: `${p.usuario}\n\nSua resposta anterior não era um JSON válido (${(e as Error).message}). Responda de novo, só com o JSON.`,
      });
    }
  }
  throw new Error("inalcançável");
}

export function extrairJson<T>(texto: string): T {
  const limpo = texto.replace(/^```(?:json)?/m, "").replace(/```\s*$/m, "");
  const inicio = limpo.indexOf("{");
  const fim = limpo.lastIndexOf("}");
  if (inicio < 0 || fim <= inicio) throw new Error("não achei um objeto JSON na resposta");
  return JSON.parse(limpo.slice(inicio, fim + 1)) as T;
}
