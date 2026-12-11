// Ideias de vídeo para o YouTube: uma vez por semana, a IA sugere vídeos a partir da linha editorial do blog,
// do que foi publicado, das novidades oficiais vistas e das buscas do Search Console. Você grava; o sistema só sugere.
import { blog } from "../config.ts";
import { banco, registrar } from "../db.ts";
import { pedirJson } from "../ia/openrouter.ts";
import { contextoDoNegocio } from "../ia/instrucoes.ts";

export interface IdeiaVideo {
  id: number;
  em: string;
  titulo: string;
  busca: string;
  gancho: string;
  roteiro: string; // JSON com os tópicos
  duracao: string;
  artigo: string | null;
  motivo: string;
  status: "nova" | "gravado" | "descartada";
}

interface Resposta {
  ideias: { titulo: string; busca: string; gancho: string; roteiro: string[]; duracao: string; artigo?: string | null; motivo: string }[];
}

export function ideiasDeVideo(status?: IdeiaVideo["status"]): IdeiaVideo[] {
  return (status
    ? banco().prepare("SELECT * FROM ideias_video WHERE status = ? ORDER BY id DESC").all(status)
    : banco().prepare("SELECT * FROM ideias_video ORDER BY id DESC LIMIT 200").all()) as unknown as IdeiaVideo[];
}

export function marcarIdeia(id: number, status: IdeiaVideo["status"]): void {
  banco().prepare("UPDATE ideias_video SET status = ? WHERE id = ?").run(status, id);
}

/** Gera as ideias da semana. Devolve quantas entraram. */
export async function gerarIdeiasDeVideo(): Promise<number> {
  const b = blog();
  const v = b.videos;
  if (!v || v.ativo === false) return 0;
  const quantas = Math.min(Math.max(v.porSemana ?? 5, 1), 10);
  const tema = v.tema?.trim() || b.temas.foco.join(", ");
  const publicados = banco().prepare("SELECT palavra, url FROM trabalhos WHERE status = 'publicado' AND url IS NOT NULL ORDER BY id DESC LIMIT 30").all() as { palavra: string; url: string }[];
  const novidades = banco().prepare("SELECT titulo, fonte FROM noticias_vistas ORDER BY visto_em DESC LIMIT 25").all() as { titulo: string; fonte: string }[];
  const palavras = tema
    .toLowerCase()
    .split(/[^a-zà-ú0-9]+/)
    .filter((w) => w.length > 3);
  const buscas = (banco().prepare("SELECT busca, SUM(impressoes) AS i FROM metricas WHERE dia > date('now','-90 days') GROUP BY busca ORDER BY i DESC LIMIT 400").all() as { busca: string; i: number }[])
    .filter((r) => palavras.some((w) => r.busca.toLowerCase().includes(w)))
    .slice(0, 25);
  const jaTem = ideiasDeVideo().map((i) => i.titulo);

  const r = await pedirJson<Resposta>({
    etapa: "videos",
    esforco: "medium",
    maxTokens: 6000,
    sistema: `Você planeja vídeos de YouTube para o canal da empresa dona do blog ${b.site.nome}. Os vídeos são gravados por uma pessoa da empresa, falando para a câmera ou mostrando a tela, em ${b.site.idioma}. Cada ideia precisa responder uma dúvida que as pessoas realmente buscam e servir a quem decide a compra.\n\n${contextoDoNegocio()}`,
    usuario: `Sugira ${quantas} ideias de vídeo sobre: ${tema}.

## Pautas da linha editorial do blog (prioridade primeiro)
${b.pautas.map((p) => `- ${p.palavra}${p.prioridade ? " (PRIORIDADE)" : ""}${p.nota ? `: ${p.nota}` : ""}`).join("\n") || "- (vazio)"}

## Artigos já publicados (o vídeo pode apontar para eles na descrição)
${publicados.map((p) => `- ${p.palavra} | ${p.url}`).join("\n") || "- (nenhum)"}

## Novidades oficiais vistas nas últimas semanas (podem virar vídeo de atualização)
${novidades.map((n) => `- ${n.titulo} (${n.fonte})`).join("\n") || "- (nenhuma)"}

## Buscas reais do Search Console ligadas ao tema (impressões em 90 dias)
${buscas.map((x) => `- ${x.busca} (${x.i})`).join("\n") || "- (o blog ainda não aparece para buscas desse tema)"}

## Ideias que já existem (não repita)
${jaTem.map((t) => `- ${t}`).join("\n") || "- (nenhuma)"}

## Regras
- O título é como a pessoa buscaria no YouTube, com até 70 caracteres, sem clickbait e sem promessa.
- "busca": a frase que a pessoa digita para achar esse vídeo.
- "gancho": o que dizer nos primeiros 15 segundos, em uma ou duas frases faladas.
- "roteiro": de 5 a 7 tópicos curtos, na ordem em que entram no vídeo. Só o que dá para explicar com fatos de fontes oficiais; nada de preço, data ou recurso que não esteja nos fatos do negócio.
- "duracao": estimativa, como "6 a 8 min".
- "artigo": o endereço de um artigo publicado da lista que o vídeo pode citar, ou null.
- "motivo": uma frase dizendo por que esse vídeo vale a gravação (qual busca, qual dúvida de cliente, qual novidade).
- Misture formatos: explicação para iniciante, comparação, passo a passo, erros comuns e atualização/novidade.

Responda {"ideias":[{"titulo":"","busca":"","gancho":"","roteiro":[""],"duracao":"","artigo":null,"motivo":""}]}`,
  });

  let n = 0;
  const vistos = new Set(jaTem.map((t) => t.toLowerCase()));
  for (const i of (r.ideias ?? []).slice(0, quantas)) {
    if (!i?.titulo || vistos.has(i.titulo.toLowerCase())) continue;
    vistos.add(i.titulo.toLowerCase());
    banco()
      .prepare("INSERT INTO ideias_video (titulo, busca, gancho, roteiro, duracao, artigo, motivo) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(i.titulo, i.busca ?? "", i.gancho ?? "", JSON.stringify(i.roteiro ?? []), i.duracao ?? "", i.artigo ?? null, i.motivo ?? "");
    n++;
  }
  registrar("info", `Ideias de vídeo: ${n} nova(s) para o YouTube`);
  return n;
}
