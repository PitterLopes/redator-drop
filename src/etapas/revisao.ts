// Revisão de 4 semanas: mede o que foi publicado. Se uma página que já trazia clientes caiu, ela volta ao que era.
import { blog } from "../config.ts";
import { atualizarTrabalho, banco, registrar, type Trabalho } from "../db.ts";
import { desempenho, ultimoDiaMedido } from "../google/searchconsole.ts";
import { voltar } from "./publicar.ts";
import { podeMexerNoSite } from "./preparar.ts";

export async function revisarPublicados(): Promise<number> {
  const dia = ultimoDiaMedido();
  if (!dia) return 0;
  const hoje = new Date().toISOString().slice(0, 10);
  const lista = banco()
    .prepare("SELECT * FROM trabalhos WHERE status = 'publicado' AND revisado = 0 AND revisar_em IS NOT NULL AND revisar_em <= ?")
    .all(hoje) as unknown as Trabalho[];
  const r = blog().regras;
  for (const t of lista) {
    if (!t.url) continue;
    const depois = desempenho(t.url, null, dia);
    let nota = `Revisão ${hoje}: ${depois.cliques} cliques, ${depois.impressoes} impressões, posição ${depois.posicao.toFixed(1)} nos últimos 28 dias`;
    if (t.posicao_antes) nota += ` (antes: posição ${t.posicao_antes.toFixed(1)}, ${t.cliques_antes ?? 0} cliques)`;
    const mexeuEmPaginaQueRendia = ["atualizar", "acrescentar", "juntar"].includes(t.tipo) && (t.cliques_antes ?? 0) > 0 && t.posicao_antes;
    const caiu = mexeuEmPaginaQueRendia && depois.posicao - t.posicao_antes! >= r.quedaDePosicaoParaVoltar && depois.cliques < (t.cliques_antes ?? 0) * 0.7;
    if (caiu && podeMexerNoSite()) {
      try {
        await voltar(t.id, `${nota}. Caiu; voltou à versão anterior.`);
        continue;
      } catch (e) {
        nota += `. Caiu, mas não consegui voltar: ${(e as Error).message}`;
      }
    } else if (caiu) nota += ". Caiu; com o envio real desligado, não voltei a página.";
    atualizarTrabalho(t.id, { revisado: 1, nota });
    registrar(caiu ? "aviso" : "info", `Trabalho ${t.id} (${t.url}): ${nota}`);
  }
  return lista.length;
}
