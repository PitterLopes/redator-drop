// WordPress pela API REST, com usuário e senha de aplicativo. Redirecionamentos pelo plugin Redirection.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { ambiente, blog } from "../config.ts";
import { wpFalso } from "./falso.ts";

export interface Post {
  id: number;
  slug: string;
  link: string;
  status: string;
  title: { raw?: string; rendered: string };
  content: { raw?: string; rendered: string };
  excerpt?: { raw?: string; rendered: string };
  featured_media: number;
  categories?: number[];
  meta?: Record<string, unknown>;
  modified?: string;
}

export interface Midia {
  id: number;
  source_url: string;
  alt_text?: string;
}

export interface ClienteWp {
  listarPosts(): Promise<Post[]>;
  post(id: number): Promise<Post>;
  criarPost(dados: Record<string, unknown>): Promise<Post>;
  atualizarPost(id: number, dados: Record<string, unknown>): Promise<Post>;
  lixo(id: number): Promise<void>;
  enviarMidia(arquivo: string, alt: string, titulo: string, legenda?: string): Promise<Midia>;
  criarRedirecionamento(de: string, para: string): Promise<void>;
  listarRedirecionamentos(): Promise<{ de: string; para: string }[]>;
  eu(): Promise<{ id: number; name: string; roles?: string[] }>;
}

export class ClienteReal implements ClienteWp {
  private base = `${blog().site.url}/wp-json`;
  private auth = "Basic " + Buffer.from(`${ambiente().wpUsuario}:${ambiente().wpSenhaAplicativo}`).toString("base64");

  private async req<T>(caminho: string, init: RequestInit = {}): Promise<T> {
    for (let tentativa = 1; ; tentativa++) {
      const resp = await fetch(this.base + caminho, {
        ...init,
        headers: { Authorization: this.auth, ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(120_000),
      });
      const texto = await resp.text();
      if (resp.ok) return (texto ? JSON.parse(texto) : {}) as T;
      if (tentativa < 3 && resp.status >= 500) {
        await new Promise((ok) => setTimeout(ok, 4000 * tentativa));
        continue;
      }
      let msg = texto.slice(0, 300);
      try {
        msg = (JSON.parse(texto) as { message?: string }).message ?? msg;
      } catch {
        /* texto puro */
      }
      throw new Error(`WordPress ${resp.status} em ${caminho}: ${msg}`);
    }
  }

  async listarPosts(): Promise<Post[]> {
    const todos: Post[] = [];
    for (let pagina = 1; pagina < 50; pagina++) {
      const lote = await this.req<Post[]>(`/wp/v2/posts?per_page=100&page=${pagina}&status=publish&context=edit&_fields=id,slug,link,status,title,content,excerpt,featured_media,categories,meta,modified`).catch((e: Error) => {
        if (/400/.test(e.message)) return [] as Post[];
        throw e;
      });
      todos.push(...lote);
      if (lote.length < 100) break;
    }
    return todos;
  }

  post(id: number): Promise<Post> {
    return this.req<Post>(`/wp/v2/posts/${id}?context=edit`);
  }

  criarPost(dados: Record<string, unknown>): Promise<Post> {
    return this.req<Post>("/wp/v2/posts", { method: "POST", body: JSON.stringify(dados) });
  }

  atualizarPost(id: number, dados: Record<string, unknown>): Promise<Post> {
    return this.req<Post>(`/wp/v2/posts/${id}`, { method: "POST", body: JSON.stringify(dados) });
  }

  async lixo(id: number): Promise<void> {
    await this.req(`/wp/v2/posts/${id}`, { method: "DELETE" });
  }

  async enviarMidia(arquivo: string, alt: string, titulo: string, legenda?: string): Promise<Midia> {
    const fd = new FormData();
    const tipo = arquivo.endsWith(".webp") ? "image/webp" : "image/png";
    fd.append("file", new Blob([readFileSync(arquivo)], { type: tipo }), basename(arquivo));
    fd.append("alt_text", alt);
    fd.append("title", titulo);
    if (legenda) fd.append("caption", legenda);
    return this.req<Midia>("/wp/v2/media", { method: "POST", body: fd });
  }

  /**
   * 301 de um endereço para outro. Se o endereço já tem 301, atualiza o destino em vez de duplicar.
   * Redirecionamentos que apontavam para o endereço antigo passam a apontar direto para o novo (sem cadeia).
   * flag_query "pass": links com parâmetros (UTM) também redirecionam e levam os parâmetros junto.
   */
  async criarRedirecionamento(de: string, para: string): Promise<void> {
    const caminho = (u: string) => new URL(u, blog().site.url).pathname.replace(/\/+$/, "") || "/";
    const origem = caminho(de);
    const existentes = await this.redirecionamentosCompletos();
    const grupos = await this.req<{ items: { id: number }[] }>("/redirection/v1/group");
    const grupo = grupos.items?.[0]?.id ?? 1;
    const corpo = (url: string, g: number) => ({
      url,
      match_type: "url",
      action_type: "url",
      action_code: 301,
      action_data: { url: para },
      group_id: g,
      regex: false,
      match_data: { source: { flag_query: "pass", flag_case: true, flag_trailing: true, flag_regex: false } },
    });
    const mesmo = existentes.find((r) => caminho(r.url) === origem);
    if (mesmo) {
      if (caminho(mesmo.action_data?.url ?? "") !== caminho(para))
        await this.req(`/redirection/v1/redirect/${mesmo.id}`, { method: "POST", body: JSON.stringify(corpo(mesmo.url, mesmo.group_id)) });
    } else {
      await this.req("/redirection/v1/redirect", { method: "POST", body: JSON.stringify(corpo(origem + "/", grupo)) });
    }
    for (const r of existentes) {
      if (r.id !== mesmo?.id && caminho(r.action_data?.url ?? "") === origem)
        await this.req(`/redirection/v1/redirect/${r.id}`, { method: "POST", body: JSON.stringify(corpo(r.url, r.group_id)) });
    }
  }

  private async redirecionamentosCompletos(): Promise<{ id: number; url: string; group_id: number; action_data: { url: string } }[]> {
    const r = await this.req<{ items: { id: number; url: string; group_id: number; action_data: { url: string } }[] }>("/redirection/v1/redirect?per_page=200");
    return r.items ?? [];
  }

  async listarRedirecionamentos(): Promise<{ de: string; para: string }[]> {
    const r = await this.req<{ items: { url: string; action_data: { url: string } }[] }>("/redirection/v1/redirect?per_page=200");
    return (r.items ?? []).map((i) => ({ de: i.url, para: i.action_data?.url }));
  }

  eu(): Promise<{ id: number; name: string; roles?: string[] }> {
    return this.req("/wp/v2/users/me?context=edit");
  }
}

let instancia: ClienteWp | null = null;
export function wp(): ClienteWp {
  if (!instancia) instancia = ambiente().falso ? wpFalso() : new ClienteReal();
  return instancia;
}

export function trocarWpParaTestes(c: ClienteWp | null): void {
  instancia = c;
}

/** Lê a página como um visitante (sem login), para conferir o que está no ar. */
export async function lerComoVisitante(url: string): Promise<{ status: number; html: string; destino: string }> {
  if (ambiente().falso) return { status: 200, html: "<title>simulado</title>", destino: url };
  const u = new URL(url);
  u.searchParams.set("nc", String(Date.now()));
  const resp = await fetch(u, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0 RedatorDrop" }, signal: AbortSignal.timeout(30_000) });
  return { status: resp.status, html: resp.status === 200 ? await resp.text() : "", destino: resp.headers.get("location") ?? "" };
}

/** Confere se um link responde (200 depois de seguir redirecionamentos). */
export async function linkResponde(url: string): Promise<number> {
  if (ambiente().falso) return 200;
  try {
    const resp = await fetch(url, { method: "GET", redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 RedatorDrop" }, signal: AbortSignal.timeout(20_000) });
    return resp.status;
  } catch {
    return 0;
  }
}
