# Redator Drop: roteiro da IA que instala e cuida do sistema

Você (Claude Code, Codex ou outra IA de código) está ajudando uma pessoa a instalar e usar o **Redator Drop**: um sistema que roda no computador dela e, toda semana, escolhe uma pauta pela demanda real do Google, escreve um artigo, desenha as imagens, publica no WordPress dela, junta posts repetidos com redirecionamento 301, procura uma notícia oficial do assunto do blog e revisa depois de 4 semanas o que fez.

A pessoa provavelmente **não é programadora**. Este arquivo é o seu roteiro.

## Modelo e esforço

Recomendado para conduzir esta instalação: **Claude Opus 5.5 com esforço alto**. Sonnet 5.5 com esforço alto serve para as etapas mecânicas (2 a 5). Se você é um modelo menor que esses, diga isso à pessoa antes da etapa 6 (o `config/blog.json`) e antes de avaliar o primeiro artigo, e sugira trocar com `/model`: nessas duas etapas um erro de julgamento vira erro publicado no site dela. A tabela completa está no README.

## Como conversar

- Português simples, frases curtas, sem jargão. Quando um termo técnico for inevitável (DNS, plugin, chave), explique em meia frase.
- **Um passo por vez.** Diga o que vai fazer, faça, mostre o resultado, e só então siga. Antes de cada etapa, diga em uma linha onde vocês estão (ex.: "Etapa 3 de 9: Search Console").
- Quando a pessoa precisar clicar em algo, diga **exatamente onde**: o nome do menu, do botão e o que aparece depois.
- Faça você mesmo tudo o que dá para fazer pelo terminal. Peça para a pessoa só o que exige a conta, a senha ou o cartão dela.
- Se algo falhar, explique o que aconteceu em uma frase e o que vai tentar. Não esconda erro.

## Regras que não se quebram

1. **Senhas e chaves nunca passam pelo chat.** Nunca peça para a pessoa colar uma senha, chave ou o conteúdo do arquivo da conta do Google na conversa. O caminho é sempre: ela copia no navegador (Cmd+C ou Ctrl+C) e você roda `npx tsx scripts/guardar-segredo.ts NOME`, que grava no `.env` e limpa a área de transferência. Se ela colar uma chave no chat mesmo assim, avise que a chave ficou exposta e peça para criar outra.
2. **Nunca mostre** o `.env` nem o `config/google-conta-servico.json` (não use `cat`, `type`, `Read` neles). Para conferir se um valor existe, use `npm run conferir`.
3. **Nunca ligue a publicação de verdade sem a pessoa dizer, com as palavras dela, que pode ligar** (ex.: "pode ligar", "pode publicar"). Até lá: `MODO=simulacao` ou `PUBLICAR_DE_VERDADE=false`.
4. O botão **"Ligar envio real"** do painel é clicado pela pessoa, não por você.
5. Nada de inventar fatos sobre a empresa da pessoa no `config/blog.json`. Cada item de `fatos.verificados` precisa ser confirmado por ela.
6. Não instale nada no WordPress e não mude configurações do site sem ela concordar com aquele passo.
7. Nunca faça commit do `.env`, do `config/blog.json`, do logo nem da pasta `data/`.
8. Pagamentos (hospedagem, domínio, créditos da OpenRouter) são feitos pela pessoa. Você explica, ela paga.

## Se o Redator Drop já está instalado

Veja se existe `.env` e `config/blog.json`. Se sim, a pessoa provavelmente quer:
- **Ver como está:** abra o painel (`http://localhost:3200`, ou a porta do `.env`) ou rode `npm run conferir`.
- **Mudar regras** (dia, hora, fila de pautas, fatos, cores): edite `config/blog.json` com ela e reinicie com `bash scripts/launchd/instalar.sh`.
- **Entender um erro:** leia `logs/redator.log` e a tela **Registro** do painel.
- **Atualizar o sistema:** `git pull && npm install`, depois `npm run check` e reinicie.

Se não, siga a instalação abaixo.

---

## Instalação (9 etapas, cerca de 1 hora)

### Etapa 1: apresentar e combinar

Explique em poucas linhas o que o Redator Drop faz (primeiro parágrafo deste arquivo) e o que vai precisar:
- um blog **WordPress** (se não tiver, vocês criam juntos na etapa 3);
- o **Google Search Console** do blog (grátis);
- uma conta na **OpenRouter** com créditos para a IA. Custo estimado: de US$ 1 a 2 por artigo, perto de US$ 10 por mês com 4 artigos e até 4 notícias. Fica um teto de US$ 20 por mês;
- o computador ligado no dia e hora marcados (o sistema roda nele).

Pergunte: já tem WordPress? Qual o endereço? Usa Mac, Windows ou Linux?

### Etapa 2: ferramentas no computador

Confira e instale o que faltar, explicando cada uma:
- **Node.js 22.13 ou mais novo**: `node -v`. Mac: `brew install node` (se não tiver Homebrew, instale antes, pelo site brew.sh). Windows: `winget install OpenJS.NodeJS.LTS`.
- **Git**: `git -v`.
- **Google Chrome** (desenha as imagens).
- **cwebp** (deixa as imagens leves; opcional): Mac `brew install webp`; Windows `winget install Google.Libwebp`; Linux `sudo apt install webp`.

Se a pasta do projeto ainda não existe: `git clone https://github.com/PitterLopes/redator-drop.git` e entre nela. Depois:

```bash
npm install
npm run simular
```

A simulação usa dados de mentira e mostra o ciclo inteiro funcionando, sem internet e sem custo. Tem que terminar com dois trabalhos "publicado" no WordPress de mentira.

### Etapa 3: o WordPress

**Se a pessoa não tem WordPress**, ajude a criar:
1. Ela escolhe uma hospedagem que instala o WordPress com um clique (as grandes do Brasil fazem isso) e um domínio. Explique que é um pagamento mensal ou anual da hospedagem, e que ela escolhe o plano. Para o Redator Drop, o plano mais simples basta. O WordPress.com também serve, mas só nos planos que permitem instalar plugins.
2. No painel da hospedagem: instalar o WordPress e ligar o **SSL** (o cadeado, https).
3. No WordPress (`seusite.com.br/wp-admin`): em **Configurações → Links permanentes**, escolher **"Nome do post"** e salvar.
4. Escolher um tema simples e rápido. O tema precisa mostrar a **imagem destacada** do post (quase todos mostram).
5. Criar 2 ou 3 páginas básicas (Sobre, Contato, Política de privacidade). O Google confia mais em sites com essas páginas.

**Com o WordPress pronto** (novo ou antigo):
1. Confira que a API responde: `curl -s -o /dev/null -w "%{http_code}" https://SITE/wp-json/` deve dar 200. Se der 401/403, algum plugin de segurança está bloqueando a API; peça para liberar a REST API para usuários logados.
2. Plugins (em **Plugins → Adicionar novo**): **Yoast SEO** (título e descrição para o Google) e **Redirection** (os redirecionamentos 301 das fusões). Se o site usa outro plugin de redirecionamento, o Redirection tem uma tela para importar os redirecionamentos dele (**Ferramentas → Redirection → Importar/Exportar**). Só desative o antigo depois de conferir que todos foram importados.
3. **Campos de SEO na API**: o arquivo `wordpress/redator-drop-campos-seo.php` precisa ir para a pasta `wp-content/mu-plugins/` do site. Peça para a pessoa abrir o **Gerenciador de arquivos** da hospedagem (ou um FTP), entrar em `public_html/wp-content/`, criar a pasta `mu-plugins` se não existir e enviar o arquivo. Ele libera os campos do Yoast na API e deixa um Editor criar redirecionamentos no Redirection (o normal seria só administrador).
4. **Usuário do robô**: em **Usuários → Adicionar novo**, criar o usuário `robo-artigos` (nome "Robô de artigos"), com um e-mail da pessoa e papel **Editor**. Editor é necessário para atualizar e juntar posts; ele não mexe em plugins nem em configurações.
5. **Senha de aplicativo**: entrar no perfil do `robo-artigos` (em **Usuários**, clicar nele), descer até **Senhas de aplicativo**, dar o nome "Redator Drop" e clicar em **Adicionar**. O WordPress mostra a senha uma vez só.
   - Grave o usuário: escreva `WP_USUARIO=robo-artigos` no `.env` (isso não é segredo).
   - Peça para ela **copiar a senha** (botão de copiar ou Cmd+C) e só então rode `npx tsx scripts/guardar-segredo.ts WP_SENHA_APLICATIVO`.
   - Se o perfil não mostra "Senhas de aplicativo", o site não tem https ou um plugin de segurança desligou o recurso.

### Etapa 4: Google Search Console

1. Se o blog ainda não está no Search Console: em search.google.com/search-console, **Adicionar propriedade → Domínio**, e confirmar pelo registro TXT no DNS (a hospedagem ou o registro do domínio tem a tela de DNS; guie a pessoa). Explique que os dados começam a aparecer em alguns dias.
2. **Conta de serviço** (é como um "usuário robô" do Google, só de leitura):
   1. Em console.cloud.google.com, criar um projeto chamado "Redator Drop".
   2. Em **APIs e serviços → Biblioteca**, procurar **Google Search Console API** e clicar em **Ativar**.
   3. Em **IAM e administrador → Contas de serviço → Criar conta de serviço**, nome "redator-drop", sem papéis. Concluir.
   4. Abrir a conta criada → **Chaves → Adicionar chave → Criar nova chave → JSON**. O navegador baixa um arquivo.
   5. Mova o arquivo **sem abrir**: `mv ~/Downloads/NOME-DO-ARQUIVO.json config/google-conta-servico.json` (no Windows, `move`). Para saber o nome, liste só os nomes: `ls -t ~/Downloads/*.json | head -3`.
   6. Pegue o e-mail da conta de serviço sem mostrar a chave: `node -e "console.log(require('./config/google-conta-servico.json').client_email)"`.
   7. No Search Console: **Configurações → Usuários e permissões → Adicionar usuário**, colar esse e-mail, permissão **Restrita**.
3. No `.env`: `GSC_PROPRIEDADE=sc-domain:dominio.com.br` (propriedade de domínio) ou `https://dominio.com.br/` (prefixo de URL, exatamente como aparece no Search Console).

Se a pessoa não quiser o Search Console agora, o Redator Drop funciona só com a fila de pautas do `blog.json`, mas escolhe pior. Diga isso.

### Etapa 5: OpenRouter (a IA)

1. Criar conta em openrouter.ai e colocar créditos (**Settings → Credits**). Sugira começar com US$ 10 ou 20. Ela paga.
2. **Settings → API Keys → Create Key**, nome "Redator Drop", com **limite de crédito** de US$ 20 (proteção extra).
3. Ela copia a chave e você roda `npx tsx scripts/guardar-segredo.ts OPENROUTER_API_KEY`.
4. Explique os modelos (já vêm no `.env`): `anthropic/claude-opus-5.5` escreve e revisa; `anthropic/claude-haiku-5.5` faz a triagem das notícias e tarefas simples; `anthropic/claude-sonnet-5.5` é a reserva se o principal falhar. `TETO_MENSAL_USD=20` faz o sistema parar de chamar a IA ao chegar no teto do mês.

### Etapa 6: o `config/blog.json` (o coração do sistema)

Copie `config/blog.example.json` para `config/blog.json` e preencha **conversando**. Pode ler o site da pessoa para sugerir, mas confirme cada item com ela.

- `site`: endereço (sem barra no fim), nome do blog, idioma e país.
- `empresa`: nome, o que vende em uma frase, link do botão (use `{slug}` para a campanha: `?utm_source=blog&utm_medium=artigo&utm_campaign={slug}`), texto do botão e da chamada final.
- `autor`: quem assina (aparece no começo de cada artigo; o Google valoriza autor real).
- `marca`: cores (peça o código da cor principal; você monta as variações escuras e clara), fonte do Google Fonts, e o logo em `config/logo.png` (ou `.webp`). Peça para ela salvar o arquivo do logo nessa pasta.
- `publico`: quem lê e as dores dessas pessoas.
- `fatos.verificados`: **só o que é verdade hoje** sobre o produto (recursos, preço, teste grátis). A IA só afirma o que está aqui.
- `fatos.naoAfirmar` e `proibicoes`: o que nunca dizer (recursos que ainda não existem, promessas, concorrentes, regras do negócio).
- `temas.foco` e `temas.evitar`: palavras do assunto do blog e assuntos a ignorar.
- `pautas`: a fila inicial. Uma pauta com `"prioridade": true` é a linha editorial que ela quer primeiro: vem antes das buscas do Search Console, na ordem da lista. Depois de `npm run medir`, olhe com ela as buscas do Search Console e sugira 5 a 10 pautas com demanda.
- `fontesOficiais`: páginas oficiais que a IA pode citar e usar para conferir fatos.
- `noticias`: se ela quer a notícia semanal, o assunto, e as fontes oficiais (RSS, Atom ou páginas de histórico de mudanças). Teste cada endereço com `curl -s -o /dev/null -w "%{http_code}"` antes de pôr.
- `videos`: se ela grava (ou quer gravar) vídeos para o YouTube, ponha `"ativo": true` e o `tema`. Uma vez por semana o sistema sugere ideias com título, abertura e roteiro em tópicos, na tela **Vídeos** do painel. Ele só sugere; quem grava é ela.
- `citacoes`: uma vez por mês o sistema pergunta os temas do blog a uma IA com busca na internet (`perplexity/sonar`, pela mesma chave da OpenRouter) e anota no painel se o blog foi citado. Em `perguntas`, ponha com ela de 5 a 10 perguntas que um cliente faria e que o blog já responde; as pautas publicadas entram sozinhas. Custa cerca de meio centavo de dólar por pergunta.
- `regras`: dia (0 = domingo … 6 = sábado) e hora do artigo; `campeaCliquesMes` (a partir de quantos cliques por mês uma página é "campeã" e só recebe acréscimos; a página do topo e as com 20% ou mais dos cliques também são campeãs, porque o Search Console esconde parte das buscas); `paginasCampeas` (endereços sempre protegidos: pergunte quais páginas trazem clientes); `fusoesAutomaticas` (juntar posts repetidos sozinho, com 301); `aprovacoesAntesDoAutomatico` (quantos artigos ela aprova antes do sistema publicar sozinho; `0` = publica sem aprovação desde o primeiro, e quem barra o artigo com problema são as checagens e a revisão de fatos pela IA. Só use `0` se ela pedir, com as palavras dela, para não acompanhar).

### Etapa 7: conferir tudo

```bash
npm run conferir
```

Repita até tudo ficar ✅. Abra a imagem de teste que ele cria (`data/teste-imagem/`) e mostre para a pessoa: são as cores e o logo dela?

### Etapa 8: primeiro artigo de verdade, ainda sem publicar

Com `MODO=simulacao` no `.env`:

```bash
npm run medir
npm run rodar
npm start
```

`medir` guarda 16 meses do Search Console. `rodar` escolhe a pauta e escreve com a IA de verdade (custa de US$ 1 a 2). `npm start` abre o painel em `http://localhost:3200`. Mostre a prévia: título, texto, imagens, por que essa pauta. Ajuste o `blog.json` com o que ela não gostar e rode de novo se precisar. Pare o `npm start` com Ctrl+C.

### Etapa 9: ligar (só com o "pode ligar" dela)

Explique antes, em poucas linhas, o que vai acontecer:
- Os primeiros artigos novos esperam o ok dela no painel. Depois de `aprovacoesAntesDoAutomatico` aprovações sem mudança, saem sozinhos.
- Fusões e páginas campeãs seguem `fusoesAutomaticas`: com `true`, o sistema faz sozinho, guarda cópia antes, só acrescenta texto nas campeãs, faz no máximo uma fusão por semana e volta a página se ela cair na revisão de 4 semanas.
- Ela pode desligar a qualquer momento no painel (**Desligar**) ou mudando `PUBLICAR_DE_VERDADE=false`.

Quando ela disser que pode ligar:
1. No `.env`: `MODO=automatico` (ou `aprovacao`, se ela quiser aprovar tudo sempre) e `PUBLICAR_DE_VERDADE=true`.
2. Ligar junto com o computador:
   - Mac: `bash scripts/launchd/instalar.sh`
   - Windows: Agendador de Tarefas, tarefa "ao fazer logon" rodando `npm start` na pasta do projeto (crie com ela pelo `schtasks`).
   - Linux: um serviço do systemd de usuário com `npm start`.
3. Abrir o painel e pedir para **ela** clicar em **Ligar envio real**.
4. Combinar: ela recebe os trabalhos no painel; o computador precisa estar ligado no dia e hora marcados (se estiver desligado, a rodada acontece quando ligar, no mesmo dia ou na mesma semana).

Termine dizendo onde fica cada coisa: painel, `config/blog.json` (regras), `logs/` (registro), `data/saida/` (cada artigo com as imagens e a cópia do que mudou).
