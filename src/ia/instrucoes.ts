// As instruções para a IA. Elas não sabem de produto nenhum: tudo vem do config/blog.json.
import { blog } from "../config.ts";

function mesAno(): string {
  return new Date().toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

export function contextoDoNegocio(): string {
  const b = blog();
  return `## O blog e a empresa
- Blog: ${b.site.nome} (${b.site.url}), em ${b.site.idioma}.
- Empresa: ${b.empresa.nome}. O que vende: ${b.empresa.produto}
- Público: ${b.publico.quem}
- Dores do público: ${b.publico.dores.join("; ")}
- Autor que assina: ${b.autor.nome}

## Fatos que você PODE afirmar sobre a empresa e o produto (só estes, com estas palavras ou equivalentes)
${b.fatos.verificados.map((f) => `- ${f}`).join("\n")}

## O que você NUNCA afirma (mesmo que pareça verdade)
${b.fatos.naoAfirmar.map((f) => `- ${f}`).join("\n")}

## Regras do negócio que não se quebram
${b.proibicoes.regras.map((r) => `- ${r}`).join("\n")}
- Frases proibidas: ${b.proibicoes.frases.map((f) => `"${f}"`).join(", ")}`;
}

export const ESTRUTURA_JSON = `Formato do artigo (JSON):
{
  "titulo": "Título do post (com a palavra-chave no começo, até 70 caracteres)",
  "slug": "endereco-curto-com-a-palavra-chave",
  "tituloSeo": "Título para o Google, até 60 caracteres",
  "metaDescricao": "Entre 120 e 155 caracteres, diz o que a pessoa vai conseguir fazer",
  "palavraChave": "a busca principal",
  "resumo": "1 ou 2 frases para o resumo do post",
  "capa": {
    "etiqueta": "GUIA 2026 | PASSO A PASSO | 30 MODELOS PRONTOS | NOVIDADE (curta, maiúsculas)",
    "titulo": "Título da capa, até 45 caracteres",
    "destaque": "uma palavra ou expressão do título da capa para pintar na cor clara",
    "subtitulo": "até 60 caracteres",
    "visual": { "tipo": "conversa", "etiqueta": "", "titulo": "", "mensagens": [{"de":"cliente","texto":"..."},{"de":"empresa","texto":"..."}], "rodape": "opcional, curto" }
              ou { "tipo": "lista", "etiqueta": "", "titulo": "título curto da lista", "itens": [{"titulo":"...","valor":"opcional"}] }
  },
  "blocos": [
    {"tipo":"paragrafo","texto":"..."},
    {"tipo":"resumo","itens":["...","..."]},
    {"tipo":"titulo","nivel":2,"texto":"..."},
    {"tipo":"lista","ordenada":true,"itens":["..."]},
    {"tipo":"tabela","cabecalho":["...","..."],"linhas":[["...","..."]]},
    {"tipo":"imagem","chave":"nome-curto","alt":"texto alternativo que descreve a imagem","legenda":"opcional",
       "imagem":{"tipo":"cartoes|passos|conversa|lista","etiqueta":"OS 3 ESTÁGIOS","titulo":"Título da imagem","itens":[{"titulo":"...","texto":"opcional","valor":"opcional"}],"mensagens":[...]}},
    {"tipo":"faq","perguntas":[{"pergunta":"...?","resposta":"..."}]},
    {"tipo":"chamada"}
  ],
  "fontes": [{"titulo":"...","url":"https://..."}]
}
No texto use só **negrito**, *itálico*, \`código\` e [links](https://...). Nada de HTML.`;

export function regrasDeEscrita(): string {
  const b = blog();
  return `## Como escrever (este é o padrão que já ranqueia e é citado por IAs)
1. A primeira frase do primeiro parágrafo é uma definição completa e em **negrito** da palavra-chave, que funcione sozinha se uma IA a citar. Depois, 2 ou 3 frases dizendo o problema e o que o artigo entrega.
2. Segundo parágrafo: "*Por ${b.autor.nome}, ${b.empresa.nome}. Atualizado em ${mesAno()}.*"
3. Logo depois, um bloco "resumo" com 4 a 6 itens que respondem a busca de verdade.
4. Subtítulos (nível 2) em forma de pergunta ou de tarefa, como a pessoa digita no Google. Nível 3 para passos e perguntas frequentes.
5. Use tabela quando houver comparação, lista numerada para passo a passo, e uma seção de erros comuns.
6. Termine com "Perguntas frequentes" (bloco faq, 4 a 6 perguntas tiradas das buscas reais que você recebeu) e o bloco "chamada" por último.
7. Coloque de 2 a 4 imagens (bloco "imagem") logo depois do subtítulo que elas explicam. Imagens resumem o texto ao lado; textos curtos.
8. Links internos: 4 a 8, só para os endereços da lista "posts do blog" que você recebeu, no meio de frases naturais. Nunca invente endereço.
9. Links externos: só para as fontes oficiais que você recebeu, quando o texto usa um fato delas. Liste em "fontes".
10. Português do Brasil simples, frases curtas, voz ativa, segunda pessoa ("você"). Exemplos concretos do dia a dia do público.
11. Não invente número, estatística, pesquisa, preço, prazo, nome de cliente ou depoimento. Sem fonte, diga sem número.
12. Nada de superlativo ou promessa ("o melhor", "líder", "garantido", "100%", "revolucionário").
13. Evite vícios de texto de IA: "no mundo atual", "é importante ressaltar", "vale destacar", "em suma", "descubra", "mergulhar", "jornada", "potencializar", "alavancar", "nos dias de hoje", travessão longo como enfeite, perguntas retóricas em série, listas de três adjetivos.
14. A empresa aparece onde ajuda de verdade (quando a ferramenta resolve o problema descrito), no máximo 3 vezes fora da chamada, sempre com fatos da lista.`;
}

export function sistemaRedator(): string {
  return `Você é o redator sênior e editor de SEO do blog ${blog().site.nome}. Escreve artigos que ficam na primeira página do Google por anos e que IAs (ChatGPT, Gemini, Perplexity, resumos do Google) citam como fonte, porque respondem a busca de forma direta, completa e correta.

${contextoDoNegocio()}

${regrasDeEscrita()}`;
}
