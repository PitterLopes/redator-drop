// Lê o .env e o config/blog.json. Tudo o que é do seu negócio mora no blog.json; o código não sabe de produto nenhum.
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

export const RAIZ = resolve(import.meta.dirname, "..");

export type Modo = "simulacao" | "aprovacao" | "automatico";

export interface FonteNoticia {
  nome: string;
  url: string;
  tipo: "rss" | "atom" | "pagina";
}

export interface Pauta {
  palavra: string;
  tipo?: "novo" | "atualizar" | "juntar" | "pilar";
  nota?: string;
  /** Linha editorial que vem antes das buscas do Search Console. */
  prioridade?: boolean;
}

export interface Blog {
  site: { url: string; nome: string; idioma: string; pais: string };
  empresa: {
    nome: string;
    produto: string;
    linkChamada: string;
    textoBotao: string;
    tituloChamada: string;
    textoChamada: string;
  };
  autor: { nome: string; assinatura: string };
  marca: {
    corPrincipal: string;
    corEscura: string;
    corMaisEscura: string;
    corClara: string;
    fundo: string;
    texto: string;
    fonte: string;
    logo: string;
  };
  imagens: {
    capa: { largura: number; altura: number };
    compartilhamento: { largura: number; altura: number };
    margemSegura: number;
  };
  publico: { quem: string; dores: string[] };
  fatos: { verificados: string[]; naoAfirmar: string[] };
  proibicoes: { frases: string[]; regras: string[] };
  temas: { foco: string[]; evitar: string[] };
  pautas: Pauta[];
  fontesOficiais: { nome: string; url: string }[];
  noticias: {
    ativo: boolean;
    fontesOficiais: FonteNoticia[];
    buscaImprensa: string[];
    assunto: string;
  };
  wordpress: { categoriaPadrao: number | null };
  /** Ideias de vídeo para o YouTube, geradas uma vez por semana e mostradas no painel. */
  videos?: { ativo?: boolean; tema?: string; porSemana?: number };
  /** Medição mensal: as IAs com busca citam o blog? `perguntas` são temas extras além do que o sistema publicou. */
  citacoes?: { ativo?: boolean; modelo?: string; maximoPorMes?: number; perguntas?: string[] };
  regras: {
    diaDaSemana: number; // 0 = domingo ... 6 = sábado
    hora: string; // "09:00"
    fusoHorario: string;
    artigosPorSemana: number;
    noticiasPorSemana: number;
    palavrasMinimas: number;
    palavrasPilar: number;
    campeaCliquesMes: number;
    /** Endereços que são sempre tratados como campeões (só recebem acréscimos). */
    paginasCampeas?: string[];
    fusoesAutomaticas: boolean;
    maxFusoesPorSemana: number;
    aprovacoesAntesDoAutomatico: number;
    impressoesMinimas: number;
    quedaDePosicaoParaVoltar: number;
  };
}

export interface Ambiente {
  modo: Modo;
  publicarDeVerdade: boolean;
  falso: boolean;
  wpUsuario: string;
  wpSenhaAplicativo: string;
  googleContaServico: string;
  gscPropriedade: string;
  openrouterChave: string;
  modeloEscrita: string;
  modeloRapido: string;
  modeloReserva: string;
  tetoMensalUsd: number;
  painelPorta: number;
  chromeCaminho: string;
}

function lerEnv(): Record<string, string> {
  const arquivo = resolve(RAIZ, ".env");
  const saida: Record<string, string> = {};
  if (existsSync(arquivo)) {
    for (const linha of readFileSync(arquivo, "utf8").split(/\r?\n/)) {
      const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      saida[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return { ...saida, ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k in saida || k.startsWith("REDATOR_"))) as Record<string, string> };
}

let cacheAmbiente: Ambiente | null = null;
export function ambiente(): Ambiente {
  if (cacheAmbiente) return cacheAmbiente;
  const e = lerEnv();
  const modo = (e.MODO || "simulacao") as Modo;
  if (!["simulacao", "aprovacao", "automatico"].includes(modo)) throw new Error(`MODO inválido no .env: ${modo}`);
  cacheAmbiente = {
    modo,
    publicarDeVerdade: e.PUBLICAR_DE_VERDADE === "true",
    falso: e.REDATOR_FALSO === "1",
    wpUsuario: e.WP_USUARIO || "",
    wpSenhaAplicativo: (e.WP_SENHA_APLICATIVO || "").replace(/\s+/g, " ").trim(),
    googleContaServico: e.GOOGLE_CONTA_SERVICO_ARQUIVO ? resolve(RAIZ, e.GOOGLE_CONTA_SERVICO_ARQUIVO) : "",
    gscPropriedade: e.GSC_PROPRIEDADE || "",
    openrouterChave: e.OPENROUTER_API_KEY || "",
    modeloEscrita: e.MODELO_ESCRITA || "anthropic/claude-opus-5.5",
    modeloRapido: e.MODELO_RAPIDO || "anthropic/claude-haiku-5.5",
    modeloReserva: e.MODELO_RESERVA || "anthropic/claude-sonnet-5.5",
    tetoMensalUsd: Number(e.TETO_MENSAL_USD || 20),
    painelPorta: Number(e.PAINEL_PORTA || 3200),
    chromeCaminho: e.CHROME_CAMINHO || "",
  };
  return cacheAmbiente;
}

let cacheBlog: Blog | null = null;
export function blog(): Blog {
  if (cacheBlog) return cacheBlog;
  const falso = ambiente().falso;
  const arquivo = process.env.REDATOR_BLOG
    ? resolve(RAIZ, process.env.REDATOR_BLOG)
    : resolve(RAIZ, falso && !existsSync(resolve(RAIZ, "config/blog.json")) ? "config/blog.example.json" : "config/blog.json");
  if (!existsSync(arquivo)) {
    throw new Error("Falta o config/blog.json. Copie o config/blog.example.json e preencha (ou peça ao Claude Code: \"quero montar o Redator Drop\").");
  }
  const texto = readFileSync(arquivo, "utf8");
  if (!falso && /\{\{[^}]+\}\}/.test(texto)) {
    const faltando = [...new Set(texto.match(/\{\{[^}]+\}\}/g))].slice(0, 8).join(", ");
    throw new Error(`O config/blog.json ainda tem campos para preencher: ${faltando}`);
  }
  const b = JSON.parse(texto) as Blog;
  b.site.url = b.site.url.replace(/\/+$/, "");
  cacheBlog = b;
  return b;
}

export function resetarConfigParaTestes(): void {
  cacheAmbiente = null;
  cacheBlog = null;
}

/** O link de chamada com a campanha do artigo (troca {slug}). */
export function linkChamada(slug: string): string {
  return blog().empresa.linkChamada.replace("{slug}", encodeURIComponent(slug));
}
