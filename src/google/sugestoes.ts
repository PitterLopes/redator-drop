// Autocompletar do Google: variações e perguntas reais que as pessoas digitam. Grátis, sem chave.
import { ambiente, blog } from "../config.ts";

export async function sugestoes(termo: string): Promise<string[]> {
  if (ambiente().falso) return [`${termo} grátis`, `como fazer ${termo}`, `${termo} passo a passo`];
  const b = blog();
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&hl=${encodeURIComponent(b.site.idioma)}&gl=${encodeURIComponent(b.site.pais.toLowerCase())}&q=${encodeURIComponent(termo)}`;
  try {
    const resp = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(15_000) });
    const tipo = resp.headers.get("content-type") ?? "";
    const charset = /charset=([\w-]+)/i.exec(tipo)?.[1] ?? "utf-8";
    const texto = new TextDecoder(charset).decode(await resp.arrayBuffer());
    const j = JSON.parse(texto) as [string, string[]];
    return j[1] ?? [];
  } catch {
    return [];
  }
}

/** O termo, mais variações com perguntas comuns ("como", "o que é", "qual"), sem repetir. */
export async function pesquisarVariacoes(termo: string): Promise<string[]> {
  const prefixos = ["", "como ", "o que é ", "qual ", "quanto custa "];
  const todas = new Set<string>();
  for (const p of prefixos) {
    for (const s of await sugestoes(p + termo)) todas.add(s);
    await new Promise((ok) => setTimeout(ok, 400));
  }
  return [...todas].slice(0, 30);
}
