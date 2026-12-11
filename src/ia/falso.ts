// Respostas de mentira para a simulação (REDATOR_FALSO=1). Nada sai do computador e nada é cobrado.
import { blog } from "../config.ts";

function paragrafos(tema: string, n: number): { tipo: "paragrafo"; texto: string }[] {
  const frases = [
    `Quem cuida de ${tema} no dia a dia sabe que a rotina muda quando a equipe cresce.`,
    "O primeiro passo é separar o que é pergunta repetida do que precisa de alguém da equipe.",
    "Depois, cada pessoa precisa saber qual conversa é dela e qual é de outro setor.",
    "Com isso, o cliente recebe a resposta certa sem repetir a mesma história duas vezes.",
    "Vale revisar esse processo uma vez por mês, olhando as conversas que demoraram mais.",
  ];
  return Array.from({ length: n }, (_v, i) => ({ tipo: "paragrafo" as const, texto: `${frases[i % frases.length]} ${frases[(i + 2) % frases.length]} ${frases[(i + 4) % frases.length]}` }));
}

function artigoFalso(palavra: string): unknown {
  const site = blog().site.url;
  const slug = palavra
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const cap = palavra.charAt(0).toUpperCase() + palavra.slice(1);
  return {
    titulo: `${cap}: guia prático para equipes`,
    slug,
    tituloSeo: `${cap}: guia prático`.slice(0, 58),
    metaDescricao: `Veja como organizar ${palavra} com passos simples, exemplos reais e os erros mais comuns que fazem o cliente esperar mais do que deveria.`.slice(0, 150),
    palavraChave: palavra,
    resumo: `Guia simulado sobre ${palavra}.`,
    capa: {
      etiqueta: "GUIA PRÁTICO",
      titulo: cap.slice(0, 40),
      destaque: cap.split(" ")[0],
      subtitulo: "Passo a passo com exemplos",
      visual: {
        tipo: "conversa",
        etiqueta: "",
        titulo: "",
        mensagens: [
          { de: "cliente", texto: "Oi, preciso de ajuda com meu pedido" },
          { de: "empresa", texto: "Claro! Já vou te passar para o setor certo." },
        ],
        rodape: "Resposta em minutos",
      },
    },
    blocos: [
      { tipo: "paragrafo", texto: `**${cap} é a forma organizada de responder clientes com processo, setores e histórico.** Este guia mostra como montar isso sem complicação.` },
      { tipo: "paragrafo", texto: "*Por Equipe, Exemplo. Atualizado agora.*" },
      { tipo: "resumo", itens: ["Separe as conversas por setor.", "Defina quem responde o quê.", "Meça o tempo de resposta.", "Revise uma vez por mês."] },
      { tipo: "titulo", nivel: 2, texto: `O que é ${palavra}?` },
      ...paragrafos(palavra, 6),
      {
        tipo: "imagem",
        chave: "passos",
        alt: `Os quatro passos para organizar ${palavra}`,
        imagem: { tipo: "passos", etiqueta: "PASSO A PASSO", titulo: "Como organizar em 4 passos", itens: [{ titulo: "Separar setores" }, { titulo: "Definir responsáveis" }, { titulo: "Criar respostas" }, { titulo: "Medir e ajustar" }] },
      },
      { tipo: "titulo", nivel: 2, texto: "Como fazer, passo a passo" },
      { tipo: "lista", ordenada: true, itens: ["Liste os assuntos mais comuns.", "Crie um setor para cada assunto.", "Escolha quem atende cada setor.", "Combine o tempo de resposta."] },
      ...paragrafos(palavra, 8),
      { tipo: "paragrafo", texto: `Para ir além, veja também [este guia relacionado](${site}/post-exemplo-1/).` },
      { tipo: "tabela", cabecalho: ["Situação", "O que fazer"], linhas: [["Cliente esperando", "Responder com prazo"], ["Assunto de outro setor", "Transferir com resumo"]] },
      { tipo: "titulo", nivel: 2, texto: "Erros comuns" },
      ...paragrafos(palavra, 6),
      { tipo: "titulo", nivel: 2, texto: "Perguntas frequentes" },
      { tipo: "faq", perguntas: [{ pergunta: `Quanto tempo leva para organizar ${palavra}?`, resposta: "Uma semana costuma bastar para o básico." }, { pergunta: "Preciso de uma ferramenta?", resposta: "Quando a equipe passa de duas pessoas, ajuda bastante." }] },
      { tipo: "chamada" },
    ],
    fontes: [],
  };
}

export function respostaFalsa(etapa: string, usuario: string): string {
  if (etapa === "escolher") {
    const m = usuario.match(/- "([^"]+)" \| (search-console|fila)/);
    return JSON.stringify({ palavra: m?.[1] ?? "atendimento ao cliente", tipo: "novo", alvoPostId: null, juntarPostIds: [], pilar: false, motivo: "Simulação: primeira pauta da lista.", buscasRelacionadas: [] });
  }
  if (etapa === "revisar") return JSON.stringify({ problemas: [] });
  if (etapa === "videos")
    return JSON.stringify({ ideias: [{ titulo: "Vídeo de teste: como funciona", busca: "como funciona", gancho: "Em dois minutos você entende.", roteiro: ["O que é", "Como usar", "Erros comuns"], duracao: "4 a 5 min", artigo: null, motivo: "Simulação." }] });
  if (etapa === "repeticao") return JSON.stringify({ repetidos: [] });
  if (etapa === "acrescentar")
    return JSON.stringify({
      acrescimos: [{ depoisDoTitulo: "inicio", blocos: [{ tipo: "resumo", itens: ["Resposta rápida simulada."] }] }],
      tituloSeo: "Título simulado",
      metaDescricao: "Meta descrição simulada com tamanho suficiente para passar na checagem de SEO do Redator Drop, sem prometer nada ao leitor.",
      palavraChave: "simulado",
    });
  if (etapa === "noticias:triagem") return JSON.stringify({ escolhida: 0, motivo: "Simulação: primeira notícia oficial.", palavra: "novidade whatsapp business" });
  if (etapa === "noticias:novidade") return JSON.stringify({ texto: "Simulação: frase curta sobre a novidade." });
  const palavra = usuario.match(/Palavra-chave principal: "([^"]+)"/)?.[1] ?? usuario.match(/Notícia: (.+)/)?.[1] ?? "atendimento ao cliente";
  return JSON.stringify(artigoFalso(palavra));
}
