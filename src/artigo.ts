// O formato do artigo que a IA devolve e a conversão para blocos do WordPress (Gutenberg).
// A IA nunca escreve HTML: escreve texto com **negrito** e [links](url); o código monta o HTML.
import { blog, linkChamada } from "./config.ts";

export interface ItemImagem {
  titulo: string;
  texto?: string;
  valor?: string;
}

export interface Mensagem {
  de: "cliente" | "empresa";
  texto: string;
}

/** Uma imagem desenhada em código. O modelo só escolhe o tipo e os textos. */
export interface EspecImagem {
  tipo: "cartoes" | "passos" | "conversa" | "lista";
  etiqueta: string;
  titulo: string;
  itens?: ItemImagem[];
  mensagens?: Mensagem[];
  rodape?: string;
}

export interface EspecCapa {
  etiqueta: string;
  titulo: string;
  destaque?: string; // palavra do título pintada na cor clara
  subtitulo: string;
  visual: EspecImagem; // "conversa" ou "lista" ficam melhores na capa
}

export type Bloco =
  | { tipo: "paragrafo"; texto: string }
  | { tipo: "titulo"; nivel: 2 | 3; texto: string }
  | { tipo: "lista"; ordenada?: boolean; itens: string[] }
  | { tipo: "tabela"; cabecalho: string[]; linhas: string[][] }
  | { tipo: "resumo"; itens: string[] }
  | { tipo: "imagem"; chave: string; imagem: EspecImagem; alt: string; legenda?: string }
  | { tipo: "faq"; perguntas: { pergunta: string; resposta: string }[] }
  | { tipo: "chamada" };

export interface Artigo {
  semChamada?: boolean; // artigo só informativo: sai sem o botão da empresa no final
  titulo: string;
  slug: string;
  tituloSeo: string;
  metaDescricao: string;
  palavraChave: string;
  resumo: string;
  capa: EspecCapa;
  blocos: Bloco[];
  fontes: { titulo: string; url: string }[];
  prazo?: string | null; // notícias: data (AAAA-MM-DD) em que a mudança passa a valer, para rever o artigo depois
}

/** Acréscimos para uma página que já traz clientes: nada sai, só entra. */
export interface Acrescimo {
  depoisDoTitulo: string | "inicio" | "antes-das-perguntas" | "fim";
  blocos: Bloco[];
}

export function escapar(t: string): string {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** **negrito**, *itálico*, `código` e [texto](url). Tudo o mais é escapado. */
export function emLinha(t: string): string {
  let h = escapar(t);
  h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_m, txt: string, url: string) => `<a href="${url.replace(/&amp;/g, "&amp;")}">${txt}</a>`);
  h = h.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  h = h.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  h = h.replace(/`([^`]+)`/g, "<code>$1</code>");
  return h;
}

const P = (t: string) => `<!-- wp:paragraph -->\n<p>${emLinha(t)}</p>\n<!-- /wp:paragraph -->\n\n`;

function H(nivel: 2 | 3, t: string): string {
  if (nivel === 2) return `<!-- wp:heading -->\n<h2 class="wp-block-heading">${emLinha(t)}</h2>\n<!-- /wp:heading -->\n\n`;
  return `<!-- wp:heading {"level":3} -->\n<h3 class="wp-block-heading">${emLinha(t)}</h3>\n<!-- /wp:heading -->\n\n`;
}

function UL(itens: string[], ordenada = false): string {
  const tag = ordenada ? "ol" : "ul";
  const attr = ordenada ? ' {"ordered":true}' : "";
  const li = itens.map((i) => `<!-- wp:list-item -->\n<li>${emLinha(i)}</li>\n<!-- /wp:list-item -->`).join("\n\n");
  return `<!-- wp:list${attr} -->\n<${tag} class="wp-block-list">${li}</${tag}>\n<!-- /wp:list -->\n\n`;
}

function TABELA(cab: string[], linhas: string[][]): string {
  const h = cab.map((c) => `<th>${emLinha(c)}</th>`).join("");
  const b = linhas.map((l) => `<tr>${l.map((c) => `<td>${emLinha(c)}</td>`).join("")}</tr>`).join("");
  return `<!-- wp:table -->\n<figure class="wp-block-table"><table><thead><tr>${h}</tr></thead><tbody>${b}</tbody></table></figure>\n<!-- /wp:table -->\n\n`;
}

function RESUMO(itens: string[]): string {
  const m = blog().marca;
  const estilo = `{"style":{"spacing":{"padding":{"top":"20px","bottom":"20px","left":"24px","right":"24px"}},"border":{"radius":"12px","left":{"color":"${m.corPrincipal}","width":"4px"}},"color":{"background":"${m.fundo}"}}}`;
  return (
    `<!-- wp:group ${estilo} -->\n<div class="wp-block-group has-background" style="border-radius:12px;border-left-color:${m.corPrincipal};border-left-width:4px;background-color:${m.fundo};padding-top:20px;padding-right:24px;padding-bottom:20px;padding-left:24px">` +
    P("**Resumo rápido**").trim() +
    "\n\n" +
    UL(itens).trim() +
    "</div>\n<!-- /wp:group -->\n\n"
  );
}

export function CHAMADA(slug: string): string {
  const m = blog().marca;
  const e = blog().empresa;
  const link = escapar(linkChamada(slug));
  return (
    `<!-- wp:group {"style":{"spacing":{"padding":{"top":"28px","bottom":"28px","left":"28px","right":"28px"}},"border":{"radius":"16px"},"color":{"background":"${m.corEscura}","text":"#ffffff"}}} -->\n` +
    `<div class="wp-block-group has-text-color has-background" style="border-radius:16px;color:#ffffff;background-color:${m.corEscura};padding-top:28px;padding-right:28px;padding-bottom:28px;padding-left:28px">` +
    `<!-- wp:heading {"level":3,"style":{"color":{"text":"#ffffff"}}} -->\n<h3 class="wp-block-heading has-text-color" style="color:#ffffff">${escapar(e.tituloChamada)}</h3>\n<!-- /wp:heading -->\n\n` +
    P(e.textoChamada) +
    `<!-- wp:buttons -->\n<div class="wp-block-buttons"><!-- wp:button {"style":{"color":{"background":"#ffffff","text":"${m.corEscura}"},"border":{"radius":"12px"}}} -->\n` +
    `<div class="wp-block-button"><a class="wp-block-button__link has-text-color has-background wp-element-button" href="${link}" style="border-radius:12px;color:${m.corEscura};background-color:#ffffff">${escapar(e.textoBotao)}</a></div>\n<!-- /wp:button --></div>\n<!-- /wp:buttons --></div>\n<!-- /wp:group -->\n\n`
  );
}

export interface ImagemEnviada {
  id: number;
  url: string;
  alt: string;
  legenda?: string;
}

function IMG(i: ImagemEnviada): string {
  const leg = i.legenda ? `<figcaption class="wp-element-caption">${emLinha(i.legenda)}</figcaption>` : "";
  return `<!-- wp:image {"id":${i.id},"sizeSlug":"full","linkDestination":"none"} -->\n<figure class="wp-block-image size-full"><img src="${escapar(i.url)}" alt="${escapar(i.alt)}" class="wp-image-${i.id}"/>${leg}</figure>\n<!-- /wp:image -->\n\n`;
}

/** Tira a marcação do texto (negrito, links) para os dados estruturados. */
function textoPuro(t: string): string {
  return t
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`]+/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Dados estruturados FAQPage (schema.org): dizem a buscadores e IAs quais são as perguntas e as respostas da página. */
export function FAQ_DADOS(perguntas: { pergunta: string; resposta: string }[]): string {
  if (!perguntas.length) return "";
  const dados = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: perguntas.map((q) => ({ "@type": "Question", name: textoPuro(q.pergunta), acceptedAnswer: { "@type": "Answer", text: textoPuro(q.resposta) } })),
  };
  // "<" vira \u003c para o texto nunca fechar a tag por engano.
  return `<!-- wp:html -->\n<script type="application/ld+json">${JSON.stringify(dados).replace(/</g, "\\u003c")}</script>\n<!-- /wp:html -->\n\n`;
}

/** Converte blocos em HTML do WordPress. As imagens entram pelo mapa chave → imagem já enviada. */
export function blocosParaHtml(blocos: Bloco[], slug: string, imagens: Record<string, ImagemEnviada>): string {
  let h = "";
  for (const b of blocos) {
    switch (b.tipo) {
      case "paragrafo":
        h += P(b.texto);
        break;
      case "titulo":
        h += H(b.nivel === 3 ? 3 : 2, b.texto);
        break;
      case "lista":
        h += UL(b.itens, b.ordenada);
        break;
      case "tabela":
        h += TABELA(b.cabecalho, b.linhas);
        break;
      case "resumo":
        h += RESUMO(b.itens);
        break;
      case "imagem": {
        const img = imagens[b.chave];
        if (img) h += IMG(img);
        break;
      }
      case "faq":
        for (const q of b.perguntas) h += H(3, q.pergunta) + P(q.resposta);
        h += FAQ_DADOS(b.perguntas);
        break;
      case "chamada":
        h += CHAMADA(slug);
        break;
    }
  }
  return h;
}

export function artigoParaHtml(a: Artigo, imagens: Record<string, ImagemEnviada>): string {
  const blocos = a.semChamada || a.blocos.some((b) => b.tipo === "chamada") ? a.blocos : [...a.blocos, { tipo: "chamada" } as Bloco];
  return blocosParaHtml(blocos, a.slug, imagens);
}

/** Texto corrido do artigo, para contar palavras e checar afirmações. */
export function textoDoArtigo(a: Pick<Artigo, "blocos">): string {
  const partes: string[] = [];
  for (const b of a.blocos) {
    if (b.tipo === "paragrafo" || b.tipo === "titulo") partes.push(b.texto);
    else if (b.tipo === "lista" || b.tipo === "resumo") partes.push(...b.itens);
    else if (b.tipo === "tabela") partes.push(...b.cabecalho, ...b.linhas.flat());
    else if (b.tipo === "faq") for (const q of b.perguntas) partes.push(q.pergunta, q.resposta);
    else if (b.tipo === "imagem") partes.push(b.alt, b.legenda ?? "");
  }
  return partes.join("\n");
}

export function contarPalavras(t: string): number {
  return t.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").split(/\s+/).filter(Boolean).length;
}

export function linksDoTexto(t: string): string[] {
  return [...t.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => m[1]);
}

/** Tira as tags e devolve só o texto de um HTML do WordPress. */
export function htmlParaTexto(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#8211;|&#8212;/g, "-")
    .replace(/&#8220;|&#8221;|&quot;/g, '"')
    .replace(/&#8217;|&#039;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}
