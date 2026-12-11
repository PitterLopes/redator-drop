// Testes com dados de mentira: nada sai do computador.
process.env.REDATOR_FALSO = "1";
process.env.REDATOR_FALSO_PUBLICAR = "1";
process.env.REDATOR_DB = ":memory:";
process.env.REDATOR_BLOG = "config/blog.example.json"; // os testes não dependem da configuração de quem instalou

import { test } from "node:test";
import assert from "node:assert/strict";

const { emLinha, blocosParaHtml, htmlParaTexto } = await import("../src/artigo.ts");
const { checarAfirmacoes, checarNadaSaiu } = await import("../src/etapas/checar.ts");
const { inserirAcrescimo, publicar } = await import("../src/etapas/publicar.ts");
const { prepararDecisao, prepararSemana, planoDe } = await import("../src/etapas/preparar.ts");
const { atualizarTrabalho, banco, trabalho } = await import("../src/db.ts");
const { wp } = await import("../src/wordpress/cliente.ts");
const { coletar } = await import("../src/google/searchconsole.ts");
const { agoraNoFuso } = await import("../src/rotina.ts");
const { lerFeed } = await import("../src/noticias/buscar.ts");

test("texto do artigo: escapa HTML e monta links e negrito", () => {
  assert.equal(emLinha('**oi** <script>x</script> [site](https://a.com/?a=1&b=2)'), '<strong>oi</strong> &lt;script&gt;x&lt;/script&gt; <a href="https://a.com/?a=1&amp;b=2">site</a>');
  const html = blocosParaHtml([{ tipo: "titulo", nivel: 2, texto: "Pergunta?" }, { tipo: "lista", itens: ["um", "dois"] }], "x", {});
  assert.match(html, /<h2 class="wp-block-heading">Pergunta\?<\/h2>/);
  assert.match(html, /<li>dois<\/li>/);
});

test("checagem: barra preço, percentual sem fonte, frase proibida e superlativo", () => {
  const p = checarAfirmacoes("Custa R$ 99 por mês e aumenta as vendas em 37%. É o melhor sistema. Garantido.", "");
  const textos = p.map((x) => x.texto).join(" | ");
  assert.match(textos, /R\$ 99/);
  assert.match(textos, /37%/);
  assert.match(textos, /o melhor sistema/);
  assert.match(textos, /Garantido|garantido/);
  assert.equal(checarAfirmacoes("A fonte diz 4 aparelhos e 30%.", "limite de 30% segundo a fonte").length, 0);
});

test("página campeã: acréscimo não pode tirar texto antigo", () => {
  const antes = "<p>Primeiro parágrafo com bastante texto para contar como trecho importante da página.</p><h2>Como fazer</h2><p>Passo a passo antigo que precisa continuar na página depois da mudança.</p><h2>Perguntas frequentes</h2><p>Resposta antiga.</p>";
  const depois = inserirAcrescimo(antes, "Como fazer", "<p>NOVO</p>");
  assert.ok(depois.indexOf("NOVO") > depois.indexOf("Passo a passo antigo") && depois.indexOf("NOVO") < depois.indexOf("Perguntas frequentes"));
  assert.ok(inserirAcrescimo(antes, "inicio", "<p>TOPO</p>").indexOf("TOPO") > antes.indexOf("</p>"));
  assert.ok(inserirAcrescimo(antes, "antes-das-perguntas", "<p>FAQ</p>").indexOf("FAQ") < inserirAcrescimo(antes, "antes-das-perguntas", "<p>FAQ</p>").indexOf("Perguntas frequentes"));
  assert.equal(checarNadaSaiu(htmlParaTexto(antes), htmlParaTexto(depois)).length, 0);
  assert.equal(checarNadaSaiu(htmlParaTexto(antes), "outro texto").length, 1);
});

test("notícias: lê RSS e Atom", () => {
  const rss = `<rss><channel><item><title>Novidade A</title><link>https://x.com/a</link><pubDate>Thu, 10 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
  const atom = `<feed><entry><title><![CDATA[Novidade B]]></title><link href="https://x.com/b"/><updated>2026-12-10T10:00:00Z</updated></entry></feed>`;
  assert.equal(lerFeed(rss, "f", true)[0].url, "https://x.com/a");
  assert.equal(lerFeed(atom, "f", true)[0].titulo, "Novidade B");
});

test("relógio: semana no formato ano-Snn", () => {
  assert.match(agoraNoFuso().semana, /^\d{4}-S\d{2}$/);
});

test("ciclo completo: escolhe, escreve, desenha, publica e liga links", async () => {
  await coletar();
  const id = await prepararSemana();
  assert.ok(id);
  assert.equal(trabalho(id!).status, "aguardando");
  const plano = planoDe(id!);
  assert.ok(plano.capaQuadrada && plano.capaLarga, "tem capa quadrada e larga");
  assert.ok(Object.keys(plano.imagens).length >= 1, "tem imagem no meio do texto");
  atualizarTrabalho(id!, { status: "aprovado" });
  await publicar(id!);
  const t = trabalho(id!);
  assert.equal(t.status, "publicado");
  assert.ok(t.url?.includes("/atendimento-ao-cliente/"));
  assert.ok(t.revisar_em);
});

test("fusão: página principal reescrita, 301 criado e post antigo no lixo", async () => {
  const id = await prepararDecisao({ palavra: "organizar atendimento", tipo: "juntar", alvoPostId: 100, juntarPostIds: [101], pilar: false, motivo: "teste", buscasRelacionadas: [] });
  assert.equal(trabalho(id).status, "aguardando");
  atualizarTrabalho(id, { status: "aprovado" });
  await publicar(id);
  assert.equal(trabalho(id).status, "publicado");
  const r = await wp().listarRedirecionamentos();
  assert.ok(r.some((x) => x.de.includes("post-exemplo-2") && x.para.includes("post-exemplo-1")));
  const vivos = (await wp().listarPosts()).map((p) => p.id);
  assert.ok(!vivos.includes(101), "o post juntado foi para o lixo");
  assert.equal(trabalho(id).url, "https://blog.exemplo.com.br/post-exemplo-1/", "o endereço da página principal não muda");
});

test("acréscimos: a página campeã só ganha texto", async () => {
  const antes = htmlParaTexto((await wp().post(102)).content.raw!);
  const id = await prepararDecisao({ palavra: "respostas rápidas", tipo: "acrescentar", alvoPostId: 102, juntarPostIds: [], pilar: false, motivo: "teste", buscasRelacionadas: [] });
  atualizarTrabalho(id, { status: "aprovado" });
  await publicar(id);
  const depois = htmlParaTexto((await wp().post(102)).content.raw!);
  assert.ok(depois.includes(antes.slice(0, 80)));
  assert.ok(depois.length > antes.length);
  assert.ok(banco().prepare("SELECT COUNT(*) AS n FROM acoes WHERE tipo = 'post_atualizado'").get());
});

test("acréscimo: barra frases copiadas da página e deixa passar texto novo", async () => {
  const { checarRepeticao } = await import("../src/etapas/checar.ts");
  const pagina = "Crie uma resposta rápida para cada atendente com o nome dele. Use o atalho com o nome da pessoa para chamar a saudação certa no começo da conversa.";
  assert.equal(checarRepeticao("Crie uma resposta rápida para cada atendente com o nome dele. Use o atalho com o nome da pessoa para chamar a saudação certa.", pagina).length, 1);
  assert.equal(checarRepeticao("Em equipes grandes, um quadro com o atalho de cada pessoa evita trocas de nome entre os turnos da manhã e da tarde.", pagina).length, 0);
});

test("campeã com posts repetidos: só acréscimos nela, 301 e lixo nos repetidos", async () => {
  const { limparCachePosts } = await import("../src/etapas/contexto.ts");
  const repetido = await wp().criarPost({ title: "Respostas rápidas (repetido)", content: "<p>Texto repetido sobre respostas rápidas.</p>", status: "publish", slug: "respostas-rapidas-repetido" });
  limparCachePosts();
  const antes = htmlParaTexto((await wp().post(102)).content.raw!);
  const id = await prepararDecisao({ palavra: "respostas rápidas", tipo: "acrescentar", alvoPostId: 102, juntarPostIds: [repetido.id], pilar: false, motivo: "teste", buscasRelacionadas: [] });
  atualizarTrabalho(id, { status: "aprovado" });
  await publicar(id);
  assert.equal(trabalho(id).status, "publicado");
  assert.ok(htmlParaTexto((await wp().post(102)).content.raw!).includes(antes.slice(0, 80)), "a campeã não perdeu texto");
  const r = await wp().listarRedirecionamentos();
  assert.ok(r.some((x) => x.de.includes("respostas-rapidas-repetido")), "o repetido ganhou 301");
  assert.ok(!(await wp().listarPosts()).some((p) => p.id === repetido.id), "o repetido foi para o lixo");
});

test("301 no Redirection: não duplica, atualiza destino, desfaz cadeia e repassa parâmetros", async () => {
  const { ClienteReal } = await import("../src/wordpress/cliente.ts");
  const regras = [
    { id: 1, url: "/antigo/", group_id: 1, action_data: { url: "https://blog.exemplo.com.br/campea/" } },
    { id: 2, url: "/mais-antigo/", group_id: 1, action_data: { url: "https://blog.exemplo.com.br/repetido/" } },
  ];
  const chamadas: { url: string; metodo: string; corpo?: any }[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    chamadas.push({ url: String(url), metodo: init.method ?? "GET", corpo: init.body ? JSON.parse(String(init.body)) : undefined });
    const json = String(url).includes("/group") ? { items: [{ id: 1 }] } : String(url).includes("/redirect?") ? { items: regras } : {};
    return new Response(JSON.stringify(json), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    const c = new ClienteReal();
    // endereço que já redireciona para o mesmo destino: nada novo é criado
    await c.criarRedirecionamento("https://blog.exemplo.com.br/antigo/", "https://blog.exemplo.com.br/campea/");
    assert.equal(chamadas.filter((x) => x.metodo === "POST").length, 0);
    // endereço novo: cria com parâmetros repassados, e a regra que apontava para ele passa a ir direto ao destino
    chamadas.length = 0;
    await c.criarRedirecionamento("https://blog.exemplo.com.br/repetido/", "https://blog.exemplo.com.br/campea/");
    const posts = chamadas.filter((x) => x.metodo === "POST");
    assert.equal(posts.length, 2);
    assert.ok(posts[0].url.endsWith("/redirection/v1/redirect") && posts[0].corpo.url === "/repetido/" && posts[0].corpo.match_data.source.flag_query === "pass");
    assert.ok(posts[1].url.endsWith("/redirection/v1/redirect/2") && posts[1].corpo.action_data.url === "https://blog.exemplo.com.br/campea/");
  } finally {
    globalThis.fetch = original;
  }
});

test("FAQ: dados estruturados FAQPage saem junto das perguntas, sem marcação no texto", async () => {
  const { blocosParaHtml } = await import("../src/artigo.ts");
  const h = blocosParaHtml([{ tipo: "faq", perguntas: [{ pergunta: "Dá para **usar** em dois celulares?", resposta: "Sim. Veja o [guia](https://blog.exemplo.com.br/guia/) </script>." }] }], "teste", {});
  const m = h.match(/<script type="application\/ld\+json">(.*?)<\/script>/s);
  assert.ok(m, "o script de dados estruturados existe e fecha uma vez só");
  const d = JSON.parse(m![1]);
  assert.equal(d["@type"], "FAQPage");
  assert.equal(d.mainEntity[0].name, "Dá para usar em dois celulares?");
  assert.equal(d.mainEntity[0].acceptedAnswer.text, "Sim. Veja o guia .");
});

test("citação por IA: anota se o blog aparece entre as fontes e em que posição", async () => {
  const { medirCitacoes, citacoesDoMes } = await import("../src/etapas/citacoes.ts");
  const { banco } = await import("../src/db.ts");
  banco().prepare("INSERT INTO trabalhos (tipo, palavra, status) VALUES ('novo', 'pergunta de teste para a ia', 'publicado')").run();
  const resumo = await medirCitacoes("2099-01");
  assert.match(resumo, /^\d+ de \d+$/);
  const linhas = citacoesDoMes("2099-01");
  const l = linhas.find((x) => x.pergunta === "pergunta de teste para a ia");
  assert.ok(l && l.citado === 1 && l.posicao === 2);
});

test("ideias de vídeo: gera, não repete o título e marca como gravado", async () => {
  const { gerarIdeiasDeVideo, ideiasDeVideo, marcarIdeia } = await import("../src/etapas/videos.ts");
  const { blog } = await import("../src/config.ts");
  blog().videos = { ativo: true, tema: "tema de teste", porSemana: 3 };
  assert.equal(await gerarIdeiasDeVideo(), 1);
  assert.equal(await gerarIdeiasDeVideo(), 0);
  const i = ideiasDeVideo("nova")[0];
  marcarIdeia(i.id, "gravado");
  assert.equal(ideiasDeVideo("nova").length, 0);
});
