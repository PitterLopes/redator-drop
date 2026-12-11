// Comandos: npm run conferir | rodar | medir | noticias | simular
// "conferir" testa cada peça (WordPress, Search Console, OpenRouter, Chrome) sem publicar nada.
const comando = process.argv[2] ?? "ajuda";
if (comando === "simular") {
  process.env.REDATOR_FALSO = "1";
  process.env.REDATOR_FALSO_PUBLICAR = "1";
  process.env.REDATOR_DB = process.env.REDATOR_DB ?? ":memory:";
}

import { readFileSync } from "node:fs";

const ok = (t: string) => console.log(`  ✅ ${t}`);
const falha = (t: string) => console.log(`  ❌ ${t}`);
const aviso = (t: string) => console.log(`  ⚠️  ${t}`);

async function conferir(): Promise<boolean> {
  const { ambiente, blog, RAIZ } = await import("./config.ts");
  let tudoCerto = true;
  const erro = (t: string) => {
    falha(t);
    tudoCerto = false;
  };
  console.log("\nRedator Drop: conferindo cada peça (nada é publicado)\n");

  const [maior, menor] = process.versions.node.split(".").map(Number);
  if (maior > 22 || (maior === 22 && menor >= 13)) ok(`Node ${process.versions.node}`);
  else erro(`Node ${process.versions.node}: precisa ser 22.13 ou mais novo`);

  let b;
  try {
    b = blog();
    ok(`config/blog.json: ${b.site.nome} (${b.site.url})`);
    if (/exemplo\.com\.br/.test(b.site.url)) erro("o config/blog.json ainda é o exemplo; preencha com os dados do seu blog");
  } catch (e) {
    erro((e as Error).message);
    return false;
  }
  const a = ambiente();
  ok(`Modo: ${a.modo}${a.publicarDeVerdade ? " (publicação permitida no .env)" : " (sem publicar)"}`);

  // WordPress
  const { wp } = await import("./wordpress/cliente.ts");
  try {
    const r = await fetch(`${b.site.url}/wp-json/`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`status ${r.status}`);
    ok("O site responde e a API do WordPress está ligada");
  } catch (e) {
    erro(`O site não respondeu em ${b.site.url}/wp-json/ (${(e as Error).message})`);
  }
  if (!a.wpUsuario || !a.wpSenhaAplicativo) erro("Faltam WP_USUARIO e WP_SENHA_APLICATIVO no .env");
  else {
    try {
      const eu = await wp().eu();
      const papeis = eu.roles ?? [];
      if (papeis.some((p) => ["administrator", "editor"].includes(p))) ok(`Login do WordPress: ${eu.name} (${papeis.join(", ")})`);
      else erro(`O usuário ${eu.name} tem o papel ${papeis.join(", ") || "?"}; precisa ser Editor (para atualizar e juntar posts)`);
    } catch (e) {
      erro(`O WordPress recusou o usuário e a senha de aplicativo: ${(e as Error).message}`);
    }
    try {
      const posts = await wp().listarPosts();
      ok(`${posts.length} posts publicados encontrados`);
      const comMeta = posts.find((p) => p.meta && "_yoast_wpseo_metadesc" in p.meta);
      if (comMeta) ok("Campos do Yoast (título e descrição) liberados para o Redator Drop");
      else erro("Os campos do Yoast não aparecem na API. Instale o arquivo wordpress/redator-drop-campos-seo.php (veja SETUP.md, passo do WordPress)");
    } catch (e) {
      erro(`Não consegui ler os posts: ${(e as Error).message}`);
    }
    try {
      await wp().listarRedirecionamentos();
      ok("Plugin Redirection respondendo (os 301 das fusões funcionam)");
    } catch (e) {
      if (b.regras.fusoesAutomaticas) erro(`O plugin Redirection não respondeu (${(e as Error).message}). Instale e ative o Redirection, ou desligue fusoesAutomaticas`);
      else aviso("Plugin Redirection não encontrado: as fusões ficam desligadas");
    }
  }

  // Search Console
  const { consultar } = await import("./google/searchconsole.ts");
  if (!a.googleContaServico) aviso("Sem conta de serviço do Google: o Redator Drop vai usar só a fila de pautas do blog.json");
  else {
    try {
      const fim = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
      const ini = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
      const linhas = await consultar(ini, fim);
      ok(`Search Console (${a.gscPropriedade}): ${linhas.length} linhas na última semana`);
    } catch (e) {
      const conta = (() => {
        try {
          return JSON.parse(readFileSync(a.googleContaServico, "utf8")).client_email;
        } catch {
          return "a conta de serviço";
        }
      })();
      erro(`Search Console: ${(e as Error).message}. Confira se ${conta} foi adicionado como usuário da propriedade ${a.gscPropriedade}`);
    }
  }

  // OpenRouter
  if (!a.openrouterChave) erro("Falta OPENROUTER_API_KEY no .env");
  else {
    try {
      const r = await fetch("https://openrouter.ai/api/v1/key", { headers: { Authorization: `Bearer ${a.openrouterChave}` } });
      const j = (await r.json()) as { data?: { limit: number | null; usage: number }; error?: { message: string } };
      if (!r.ok || !j.data) throw new Error(j.error?.message ?? String(r.status));
      ok(`Chave da OpenRouter válida (gasto até hoje US$ ${j.data.usage.toFixed(2)}${j.data.limit != null ? `, limite US$ ${j.data.limit}` : ", sem limite na chave"})`);
      if (j.data.limit == null) aviso("Coloque um limite de gasto na chave lá na OpenRouter (o teto do .env é a segunda proteção)");
      const c = (await (await fetch("https://openrouter.ai/api/v1/credits", { headers: { Authorization: `Bearer ${a.openrouterChave}` } })).json()) as { data?: { total_credits: number; total_usage: number } };
      if (c.data) {
        const saldo = c.data.total_credits - c.data.total_usage;
        if (saldo >= 3) ok(`Saldo da conta OpenRouter: US$ ${saldo.toFixed(2)} (cada artigo custa cerca de US$ 1 a 1,50)`);
        else erro(`Saldo da conta OpenRouter: US$ ${saldo.toFixed(2)}. É pouco para escrever um artigo: coloque créditos em openrouter.ai/settings/credits`);
      }
      const m = (await (await fetch("https://openrouter.ai/api/v1/models")).json()) as { data: { id: string; pricing: { prompt: string; completion: string } }[] };
      for (const id of [a.modeloEscrita, a.modeloRapido, a.modeloReserva]) {
        const x = m.data.find((d) => d.id === id);
        if (x) ok(`Modelo ${id}: US$ ${(Number(x.pricing.prompt) * 1e6).toFixed(2)} / ${(Number(x.pricing.completion) * 1e6).toFixed(2)} por milhão de tokens`);
        else erro(`O modelo ${id} não existe na OpenRouter; confira o nome no .env`);
      }
    } catch (e) {
      erro(`OpenRouter: ${(e as Error).message}`);
    }
  }

  // Imagens
  try {
    const { acharChrome, capaHtml, desenhar } = await import("./imagens/desenhar.ts");
    const chrome = acharChrome();
    ok(`Chrome encontrado (${chrome})`);
    const { mkdirSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const pasta = resolve(RAIZ, "data/teste-imagem");
    mkdirSync(pasta, { recursive: true });
    const arq = desenhar(
      capaHtml({ etiqueta: "TESTE", titulo: `Capa de teste do ${b.site.nome}`, destaque: "teste", subtitulo: "Se você está lendo isto, as imagens funcionam", visual: { tipo: "lista", etiqueta: "", titulo: "Checklist", itens: [{ titulo: "Chrome", valor: "ok" }, { titulo: "Cores da marca", valor: "ok" }] } }, b.imagens.capa.largura, b.imagens.capa.altura),
      b.imagens.capa.largura,
      b.imagens.capa.altura,
      pasta,
      "capa-teste",
    );
    ok(`Imagem de teste criada: ${arq}`);
    if (!arq.endsWith(".webp")) aviso("Sem o cwebp as imagens saem em PNG (mais pesadas). No Mac: brew install webp");
  } catch (e) {
    erro(`Imagens: ${(e as Error).message}`);
  }

  console.log(tudoCerto ? "\nTudo certo.\n" : "\nAlgumas peças precisam de atenção (veja os ❌ acima).\n");
  return tudoCerto;
}

async function simular(): Promise<void> {
  const { coletar } = await import("./google/searchconsole.ts");
  const { prepararSemana, prepararNoticia } = await import("./etapas/preparar.ts");
  const { publicarAprovados } = await import("./rotina.ts");
  const { banco, atualizarTrabalho } = await import("./db.ts");
  console.log("\nSimulação completa com dados de mentira (nada sai do computador, nada é cobrado)\n");
  await coletar();
  const id = await prepararSemana();
  const nid = await prepararNoticia();
  for (const t of [id, nid].filter(Boolean) as number[]) atualizarTrabalho(t, { status: "aprovado" });
  await publicarAprovados();
  const lista = banco().prepare("SELECT id, tipo, palavra, status, url, pasta, erro FROM trabalhos").all() as Record<string, unknown>[];
  for (const t of lista) console.log(`  #${t.id} ${t.tipo} "${t.palavra}": ${t.status}${t.url ? ` → ${t.url}` : ""}${t.erro ? `\n     ${t.erro}` : ""}\n     pasta: ${t.pasta}`);
  const acoes = banco().prepare("SELECT tipo, COUNT(*) AS n FROM acoes GROUP BY tipo").all() as { tipo: string; n: number }[];
  console.log(`\n  Ações no WordPress de mentira: ${acoes.map((a) => `${a.tipo} ${a.n}`).join(", ")}\n`);
  const falhou = lista.some((t) => t.status !== "publicado");
  if (falhou) process.exitCode = 1;
}

async function main(): Promise<void> {
  if (comando === "conferir") {
    if (!(await conferir())) process.exitCode = 1;
  } else if (comando === "simular") await simular();
  else if (comando === "medir") {
    const { coletar } = await import("./google/searchconsole.ts");
    console.log(`${await coletar()} linhas do Search Console guardadas`);
  } else if (comando === "rodar") {
    const { prepararSemana } = await import("./etapas/preparar.ts");
    const { publicarAprovados } = await import("./rotina.ts");
    const id = await prepararSemana();
    console.log(id ? `Trabalho ${id} preparado. Veja no painel.` : "Nenhuma pauta nesta semana.");
    await publicarAprovados();
  } else if (comando === "noticias") {
    const { prepararNoticia } = await import("./etapas/preparar.ts");
    const id = await prepararNoticia();
    console.log(id ? `Notícia ${id} preparada. Veja no painel.` : "Nenhuma notícia para esta semana.");
  } else {
    console.log("Comandos: npm run conferir | npm run simular | npm run medir | npm run rodar | npm run noticias | npm start (painel + rotina)");
  }
}

main()
  .then(async () => {
    const { fecharBanco } = await import("./db.ts");
    fecharBanco();
  })
  .catch((e) => {
    console.error(`Erro: ${(e as Error).message}`);
    process.exitCode = 1;
  });
