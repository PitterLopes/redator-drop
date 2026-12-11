# Como o Redator Drop funciona por dentro

Node 22 com TypeScript (rodado pelo `tsx`), banco SQLite que já vem no Node (`node:sqlite`) e nenhuma outra dependência de execução. As imagens são desenhadas pelo Chrome do próprio computador.

## A semana

```
rotina (a cada 10 min)
 ├─ todo dia ........ medir: Search Console → tabela metricas
 ├─ dia marcado ..... prepararSemana
 │                     escolher (dados + IA)  → novo | atualizar | acrescentar | juntar
 │                     reunirMaterial         → buscas reais, autocompletar do Google, posts para linkar, fontes oficiais
 │                     escrever + revisar     → checagens em código + 2ª leitura da IA; corrige uma vez; reescreve se ainda falhar
 │                     desenhar               → capa quadrada, capa larga, quadros
 │                     status                 → simulado | aguardando | aprovado | bloqueado
 ├─ todo dia ........ prepararNoticia (no máximo N por semana; só fonte oficial)
 ├─ todo dia ........ revisarPublicados (4 semanas depois; volta a página que caiu)
 └─ sempre .......... publicarAprovados
```

## Arquivos

| Arquivo | O que faz |
|---|---|
| `src/config.ts` | Lê `.env` e `config/blog.json`. Tudo o que é do negócio mora no `blog.json`. |
| `src/db.ts` | Banco: métricas, trabalhos, ações no site, custo da IA, notícias vistas, rodadas, registro. |
| `src/rotina.ts` | O relógio. Cada rodada acontece uma vez (marcada em `rodadas`). |
| `src/etapas/escolher.ts` | Candidatos (Search Console + fila) e decisão. Regras em código valem mesmo se a IA errar: campeã vira "acrescentar", campeã nunca vai para o lixo, limite de fusões. |
| `src/etapas/escrever.ts` | Material, escrita, revisão e acréscimos. |
| `src/etapas/checar.ts` | Preço e percentual sem fonte, frases proibidas, superlativos, SEO, links, "nada do texto antigo saiu". |
| `src/etapas/preparar.ts` | Monta o trabalho, desenha, grava a prévia e decide o status. |
| `src/etapas/publicar.ts` | Cópia antes, imagens, post, 301, links internos, "Leia também", aviso de novidade, conferência no ar, volta. |
| `src/etapas/revisao.ts` | Revisão de 4 semanas. |
| `src/noticias/buscar.ts` | RSS/Atom, páginas de histórico (detecta mudança) e Google Notícias. |
| `src/ia/openrouter.ts` | Chamadas com teto do mês, custo registrado e modelo de reserva. |
| `src/ia/instrucoes.ts` | As instruções da escrita (sem nada de negócio fixo). |
| `src/artigo.ts` | Formato do artigo e conversão para blocos do WordPress. A IA nunca escreve HTML. |
| `src/imagens/desenhar.ts` | Modelos de imagem (capa, cartões, passos, conversa, lista). |
| `src/wordpress/cliente.ts` | API REST com senha de aplicativo; Redirection para os 301. |
| `src/google/searchconsole.ts` | API do Search Console com conta de serviço (JWT assinado com `node:crypto`). |
| `src/painel/servidor.ts` | Painel local (só `127.0.0.1`). |
| `src/*/falso.ts` | Versões de mentira para `npm run simular` e os testes. |

## Proteções

- Duas chaves para mexer no site: `PUBLICAR_DE_VERDADE=true` e o botão do painel (`estado.envio_real`).
- Cópia de toda página antes de mudar (`data/saida/<trabalho>/copia-antes.json`), mais a revisão do próprio WordPress.
- Página feita com construtor visual (Elementor e parecidos) não é editada.
- Trabalho interrompido no meio vira "erro" no próximo início, para conferir o site antes de tentar de novo.
- Teto mensal de IA no código e limite na própria chave da OpenRouter.
