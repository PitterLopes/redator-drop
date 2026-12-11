// WordPress de mentira, em memória, para a simulação e os testes.
import { blog } from "../config.ts";
import type { ClienteWp, Midia, Post } from "./cliente.ts";

export function wpFalso(): ClienteWp {
  const site = blog().site.url;
  let proximo = 100;
  const posts = new Map<number, Post>();
  const redirecionamentos: { de: string; para: string }[] = [];
  const novo = (slug: string, titulo: string, texto: string): Post => ({
    id: proximo++,
    slug,
    link: `${site}/${slug}/`,
    status: "publish",
    title: { raw: titulo, rendered: titulo },
    content: { raw: `<!-- wp:paragraph -->\n<p>${texto}</p>\n<!-- /wp:paragraph -->`, rendered: `<p>${texto}</p>` },
    featured_media: 0,
    meta: { _yoast_wpseo_title: "", _yoast_wpseo_metadesc: "", _yoast_wpseo_focuskw: "" },
  });
  for (const [slug, titulo] of [
    ["post-exemplo-1", "Como organizar o atendimento da equipe"],
    ["post-exemplo-2", "Atendimento ao cliente: 10 dicas"],
    ["post-exemplo-3", "Respostas rápidas para clientes"],
  ]) {
    const p = novo(slug, titulo, `Texto de exemplo do post ${titulo}. Este parágrafo tem bastante texto para a checagem de que nada do texto antigo some quando a página recebe acréscimos.`);
    posts.set(p.id, p);
  }
  return {
    async listarPosts() {
      return [...posts.values()].filter((p) => p.status === "publish");
    },
    async post(id) {
      const p = posts.get(id);
      if (!p) throw new Error(`post ${id} não existe`);
      return p;
    },
    async criarPost(d) {
      const p = novo(String(d.slug), String(d.title), "");
      p.content = { raw: String(d.content), rendered: String(d.content) };
      p.status = String(d.status ?? "draft");
      p.meta = (d.meta as Record<string, unknown>) ?? {};
      posts.set(p.id, p);
      return p;
    },
    async atualizarPost(id, d) {
      const p = posts.get(id);
      if (!p) throw new Error(`post ${id} não existe`);
      if (d.content !== undefined) p.content = { raw: String(d.content), rendered: String(d.content) };
      if (d.title !== undefined) p.title = { raw: String(d.title), rendered: String(d.title) };
      if (d.meta) p.meta = { ...(p.meta ?? {}), ...(d.meta as Record<string, unknown>) };
      return p;
    },
    async lixo(id) {
      const p = posts.get(id);
      if (p) p.status = "trash";
    },
    async enviarMidia(arquivo, alt): Promise<Midia> {
      const id = proximo++;
      return { id, source_url: `${site}/wp-content/uploads/${arquivo.split("/").pop()}`, alt_text: alt };
    },
    async criarRedirecionamento(de, para) {
      redirecionamentos.push({ de, para });
    },
    async listarRedirecionamentos() {
      return redirecionamentos;
    },
    async eu() {
      return { id: 1, name: "Robô de artigos (simulação)", roles: ["editor"] };
    },
  };
}
