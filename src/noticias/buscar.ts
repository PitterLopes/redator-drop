// Notícias da semana: lê as fontes oficiais (RSS, Atom ou páginas de histórico de mudanças) e a imprensa (Google Notícias).
// Regra: só vira artigo o que uma fonte OFICIAL confirma. A imprensa só ajuda a saber o que está sendo falado.
import { createHash } from "node:crypto";
import { ambiente, blog, type FonteNoticia } from "../config.ts";
import { banco, gravarEstado, lerEstado } from "../db.ts";
import { htmlParaTexto } from "../artigo.ts";
import { lerTexto } from "../etapas/contexto.ts";

export interface ItemNoticia {
  titulo: string;
  url: string;
  data: string; // ISO
  fonte: string;
  oficial: boolean;
  resumo: string;
}

function tag(xml: string, nome: string): string {
  const m = xml.match(new RegExp(`<${nome}[^>]*>([\\s\\S]*?)</${nome}>`, "i"));
  return m ? htmlParaTexto(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")) : "";
}

/** Lê itens de um RSS ou Atom sem biblioteca. */
export function lerFeed(xml: string, fonte: string, oficial: boolean): ItemNoticia[] {
  const itens: ItemNoticia[] = [];
  const blocos = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  for (const b of blocos) {
    const titulo = tag(b, "title");
    let url = tag(b, "link");
    if (!url) url = b.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? "";
    const dataTxt = tag(b, "pubDate") || tag(b, "published") || tag(b, "updated") || tag(b, "dc:date");
    const data = dataTxt ? new Date(dataTxt) : new Date(NaN);
    if (!titulo || !url) continue;
    itens.push({
      titulo,
      url: url.trim(),
      data: isNaN(data.getTime()) ? new Date().toISOString() : data.toISOString(),
      fonte,
      oficial,
      resumo: (tag(b, "description") || tag(b, "summary") || tag(b, "content")).slice(0, 600),
    });
  }
  return itens;
}

async function baixar(url: string): Promise<string> {
  const resp = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 RedatorDrop", "Accept-Language": blog().site.idioma }, signal: AbortSignal.timeout(30_000) });
  if (!resp.ok) throw new Error(`${resp.status}`);
  return resp.text();
}

/** Página de histórico de mudanças: se o começo da página mudou desde a última leitura, vira um item. */
async function lerPagina(f: FonteNoticia): Promise<ItemNoticia[]> {
  const texto = await lerTexto(f.url, 8000);
  if (!texto) return [];
  const hash = createHash("sha1").update(texto.slice(0, 4000)).digest("hex");
  const chave = `pagina:${f.url}`;
  const antes = lerEstado(chave);
  gravarEstado(chave, hash);
  if (!antes || antes === hash) return []; // primeira leitura só guarda o estado
  return [{ titulo: `Atualização em ${f.nome}`, url: f.url, data: new Date().toISOString(), fonte: f.nome, oficial: true, resumo: texto.slice(0, 1500) }];
}

function itensFalsos(): ItemNoticia[] {
  const agora = new Date().toISOString();
  return [
    { titulo: "Nova regra para mensagens de empresas", url: "https://developers.facebook.com/docs/whatsapp/cloud-api/changelog", data: agora, fonte: "Histórico da API (simulação)", oficial: true, resumo: "Texto simulado." },
    { titulo: "Imprensa comenta a mudança", url: "https://news.google.com/", data: agora, fonte: "Google Notícias (simulação)", oficial: false, resumo: "Texto simulado." },
  ];
}

/** Itens novos dos últimos N dias, sem os que já foram vistos. */
export async function buscarNoticias(dias = 10): Promise<{ oficiais: ItemNoticia[]; imprensa: ItemNoticia[]; erros: string[] }> {
  const cfg = blog().noticias;
  const erros: string[] = [];
  let todos: ItemNoticia[] = [];
  if (ambiente().falso) todos = itensFalsos();
  else {
    for (const f of cfg.fontesOficiais) {
      try {
        todos.push(...(f.tipo === "pagina" ? await lerPagina(f) : lerFeed(await baixar(f.url), f.nome, true)));
      } catch (e) {
        erros.push(`${f.nome}: ${(e as Error).message}`);
      }
    }
    for (const termo of cfg.buscaImprensa) {
      const b = blog().site;
      const pais = b.pais.toUpperCase();
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(termo)}&hl=${encodeURIComponent(b.idioma)}&gl=${pais}&ceid=${pais}:${b.idioma.split("-")[0]}`;
      try {
        todos.push(...lerFeed(await baixar(url), `Google Notícias: ${termo}`, false));
      } catch (e) {
        erros.push(`Google Notícias (${termo}): ${(e as Error).message}`);
      }
    }
  }
  const limite = Date.now() - dias * 86400_000;
  const vista = banco().prepare("SELECT 1 FROM noticias_vistas WHERE url = ?");
  const marcar = banco().prepare("INSERT OR IGNORE INTO noticias_vistas (url, titulo, fonte) VALUES (?, ?, ?)");
  const novos = todos.filter((i) => new Date(i.data).getTime() >= limite && !vista.get(i.url));
  for (const i of novos) marcar.run(i.url, i.titulo, i.fonte);
  const unicos = [...new Map(novos.map((i) => [i.url, i])).values()];
  return { oficiais: unicos.filter((i) => i.oficial).slice(0, 30), imprensa: unicos.filter((i) => !i.oficial).slice(0, 30), erros };
}

export function noticiasNaSemana(): number {
  return (
    banco()
      .prepare("SELECT COUNT(*) AS n FROM trabalhos WHERE tipo = 'noticia' AND status IN ('publicado','aprovado','aguardando','preparando') AND criado_em >= datetime('now','-7 days')")
      .get() as { n: number }
  ).n;
}
