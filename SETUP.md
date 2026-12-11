# Instalação manual

O jeito mais fácil é deixar uma IA de código conduzir (veja o [README](README.md)). Este é o mesmo caminho, para quem prefere fazer sozinho. O roteiro completo, com cada clique, está no [CLAUDE.md](CLAUDE.md).

## 1. Ferramentas

- Node.js 22.13 ou mais novo, Git e Google Chrome.
- Opcional: `cwebp` (imagens mais leves). Mac: `brew install webp`.

```bash
git clone https://github.com/PitterLopes/redator-drop.git
cd redator-drop
npm install
npm run simular
```

## 2. WordPress

1. WordPress com **https** e links permanentes em "Nome do post".
2. Plugins **Yoast SEO** e **Redirection** instalados e ativos.
3. Envie `wordpress/redator-drop-campos-seo.php` para `wp-content/mu-plugins/` (libera os campos do Yoast na API e os redirecionamentos do Redirection para o papel Editor).
4. Crie o usuário `robo-artigos` com papel **Editor** e, no perfil dele, uma **senha de aplicativo** chamada "Redator Drop".

## 3. Google Search Console

1. Crie um projeto no Google Cloud, ative a **Google Search Console API** e crie uma **conta de serviço** com uma chave JSON.
2. Salve a chave em `config/google-conta-servico.json`.
3. No Search Console, adicione o e-mail da conta de serviço como usuário (**permissão Restrita**).

## 4. OpenRouter

Crie uma conta, coloque créditos e crie uma chave com limite de gasto.

## 5. Configuração

```bash
cp .env.example .env
cp config/blog.example.json config/blog.json
```

- `.env`: usuário e senha de aplicativo do WordPress, propriedade do Search Console, chave da OpenRouter, modo e teto de gasto. Para gravar senhas sem mostrar na tela: copie e rode `npx tsx scripts/guardar-segredo.ts WP_SENHA_APLICATIVO` (ou `OPENROUTER_API_KEY`).
- `config/blog.json`: site, empresa, fatos verificados, o que nunca afirmar, marca (cores, fonte e logo em `config/logo.png`), público, temas, fila de pautas, fontes oficiais, notícias e regras.

## 6. Conferir e testar

```bash
npm run conferir   # tudo precisa ficar ✅
npm run medir      # 16 meses do Search Console
npm run rodar      # primeiro artigo, ainda em simulação
npm start          # painel em http://localhost:3200
```

## 7. Ligar

1. No `.env`: `MODO=automatico` (ou `aprovacao`) e `PUBLICAR_DE_VERDADE=true`.
2. Mac: `bash scripts/launchd/instalar.sh` (liga junto com o computador). Windows: Agendador de Tarefas rodando `npm start` ao fazer logon. Linux: serviço systemd de usuário.
3. No painel, clique em **Ligar envio real**.

## Modos

| `MODO` | O que acontece |
|---|---|
| `simulacao` | Escreve e mostra no painel. Não mexe no site. |
| `aprovacao` | Tudo espera o seu ok no painel. |
| `automatico` | Artigos novos esperam o seu ok até você aprovar `aprovacoesAntesDoAutomatico` seguidos sem mudança; depois saem sozinhos. Fusões e páginas campeãs seguem `fusoesAutomaticas`. |

## Desinstalar

```bash
bash scripts/launchd/desinstalar.sh
```

E apague a senha de aplicativo no perfil do `robo-artigos` no WordPress.
