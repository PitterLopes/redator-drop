# Redator Drop

**O blog que se escreve sozinho, guiado pelo que as pessoas buscam no Google.**

O Redator Drop roda no seu computador e cuida do seu blog WordPress toda semana:

1. **Mede** o seu blog no Google Search Console: o que as pessoas buscam, em que posição você aparece, que páginas já trazem clientes.
2. **Escolhe a pauta pela demanda** e decide o melhor caminho: artigo novo, reescrever um post fraco, **juntar posts repetidos** (com redirecionamento 301) ou só **acrescentar** numa página que já é campeã.
3. **Escreve** com a IA, no formato que o Google e as IAs (ChatGPT, Gemini, Perplexity) gostam de citar: definição logo no começo, resumo, passo a passo, tabelas, perguntas frequentes, autor e data.
4. **Confere** cada afirmação contra os fatos que você aprovou e contra as fontes oficiais, testa cada link e barra promessa, preço inventado e frase proibida.
5. **Desenha as imagens** com as cores e o logo da sua marca (capa quadrada para o tema, capa larga para compartilhar e quadros explicativos), com texto alternativo.
6. **Publica**, liga os links internos e confere a página no ar como um visitante.
7. **Procura uma notícia por semana** nas fontes oficiais do seu assunto e escreve sobre ela, com link para a fonte e um aviso no seu guia relacionado.
8. **Mede se as IAs citam o blog.** Uma vez por mês pergunta os seus temas a uma IA com busca e mostra no painel em quantas respostas o blog foi citado. As perguntas frequentes de cada artigo levam a marcação FAQ, que buscadores e IAs leem.
9. **Sugere vídeos para o YouTube** (opcional): toda semana, ideias com título, abertura e roteiro em tópicos sobre o tema que você definir.
10. **Revisa depois de 4 semanas.** Se uma página que já trazia clientes caiu, ela volta sozinha à versão anterior.

Você acompanha tudo num painel no navegador e decide até onde ele vai sozinho.

## Como instalar

Você não precisa saber programar. Uma IA de código conduz a instalação conversando com você, passo a passo, e até ajuda a criar o WordPress se você ainda não tem.

1. Instale o **[Claude Code](https://claude.com/claude-code)** (ou o Codex).
2. Abra numa pasta vazia e escreva:

   > Quero instalar o Redator Drop: https://github.com/PitterLopes/redator-drop

3. Siga a conversa. A instalação leva cerca de 1 hora. Nenhuma senha passa pelo chat: você copia no navegador e o sistema guarda direto no arquivo de configuração.

Prefere fazer sozinho? Veja o [SETUP.md](SETUP.md).

## Modelo e esforço recomendados

São duas IAs diferentes: a que **instala e ajusta** o sistema com você (no Claude Code ou Codex) e a que **escreve os artigos** toda semana (pela OpenRouter).

**Para instalar e configurar na sua empresa (Claude Code)**

| | Modelo | Esforço | Quando usar |
|---|---|---|---|
| Recomendado | **Claude Opus 5.5** | **alto** (`high`) | A instalação inteira e, principalmente, a etapa 6 (o `config/blog.json`: fatos do produto, o que nunca afirmar, pautas) e a leitura do primeiro artigo de teste. É onde um erro de julgamento vira erro publicado. |
| Econômico | Claude Sonnet 5.5 | alto (`high`) | Dá conta das etapas mecânicas (ferramentas, WordPress, Search Console, chave). Para a etapa 6 e para investigar um problema, volte ao Opus. |
| Não recomendado | Claude Haiku 5.5 | — | Rápido demais para o que aqui importa: conferir fatos e não mexer no que já funciona no site. |

No Claude Code, escolha o modelo com `/model` e o esforço no seletor de esforço da sessão. Em outra ferramenta (Codex e afins), use o modelo mais capaz disponível, com raciocínio alto.

Não é preciso um modelo acima do Opus para instalar. Vale subir o esforço só se for **mudar o código** (regras de escolha de pauta, fusões, publicação): aí use Opus 5.5 com esforço alto ou muito alto e rode `npm run check` e um teste em simulação antes de ligar.

**Para escrever os artigos (OpenRouter, já vem no `.env`)**

| Tarefa | Modelo | Esforço |
|---|---|---|
| Escolher a pauta, escrever, corrigir e revisar os fatos | `anthropic/claude-opus-5.5` | alto |
| Triagem das notícias e conferência de repetição | `anthropic/claude-haiku-5.5` | — |
| Reserva, se o principal falhar | `anthropic/claude-sonnet-5.5` | alto |

Trocar o modelo de escrita por um mais barato reduz o custo, mas piora o texto longo e aumenta os erros de fato. Como o artigo fica anos no Google, a recomendação é manter o Opus.

## O que você precisa

| | Para quê | Custo |
|---|---|---|
| Um blog **WordPress** com os plugins Yoast SEO e Redirection | onde os artigos são publicados | o da sua hospedagem |
| **Google Search Console** | saber o que as pessoas buscam | grátis |
| Conta na **OpenRouter** | a IA que escreve | cerca de US$ 1 a 2 por artigo (perto de US$ 10/mês), com teto que você define |
| Um computador com **Node.js 22.13+** e **Google Chrome** | onde o Redator Drop roda | — |

## Segurança

- **Começa em simulação.** Escreve e mostra no painel, mas não mexe no site.
- **Duas chaves para publicar:** `PUBLICAR_DE_VERDADE=true` no arquivo de configuração **e** o botão "Ligar envio real" no painel.
- **Os primeiros artigos esperam o seu ok.** Só depois de algumas aprovações sem mudança ele publica sozinho (você escolhe quantas, ou se nunca).
- **Páginas campeãs só ganham texto:** o sistema confere que nada do texto antigo saiu.
- **Cópia antes de mexer** em qualquer página, e volta automática se ela cair no Google.
- **Teto de gasto** da IA por mês.
- Usa um **usuário próprio** no WordPress (papel Editor), com senha de aplicativo que você pode revogar quando quiser.

## Comandos

```bash
npm run simular   # o ciclo inteiro com dados de mentira, sem internet e sem custo
npm run conferir  # testa WordPress, Search Console, OpenRouter e imagens
npm run medir     # guarda os dados do Search Console
npm run rodar     # prepara o artigo da semana agora
npm run noticias  # procura a notícia da semana agora
npm start         # painel (http://localhost:3200) + rotina semanal
npm run check     # tipos + testes
```

## Como funciona por dentro

Veja [docs/arquitetura.md](docs/arquitetura.md).

---

Licença [MIT](LICENSE): use, modifique e distribua à vontade, mantendo o aviso de autoria.

Feito por [Pitter Lopes](https://github.com/PitterLopes), da [DropDesk](https://dropdesk.info). English: [README.en.md](README.en.md).
