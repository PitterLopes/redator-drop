// Dados de mentira do Search Console para a simulação.
import { blog } from "../config.ts";
import type { Linha } from "./searchconsole.ts";

export function linhasFalsas(inicio: string, fim: string): Linha[] {
  const site = blog().site.url;
  const buscas: [string, string, number, number][] = [
    ["atendimento ao cliente", "post-exemplo-2", 900, 18],
    ["como organizar atendimento", "post-exemplo-1", 400, 12],
    ["respostas rápidas", "post-exemplo-3", 300, 25],
  ];
  const linhas: Linha[] = [];
  const d = new Date(fim);
  const ini = new Date(inicio);
  for (let i = 0; i < 28 && d >= ini; i++, d.setDate(d.getDate() - 1)) {
    for (const [busca, slug, imp, pos] of buscas) {
      linhas.push({ dia: d.toISOString().slice(0, 10), busca, pagina: `${site}/${slug}/`, cliques: Math.round(imp / 28 / 40), impressoes: Math.round(imp / 28), posicao: pos });
    }
  }
  return linhas;
}
