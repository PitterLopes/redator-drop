// Banco local (SQLite que já vem no Node 22). Um arquivo só: data/redator.db.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { RAIZ, ambiente } from "./config.ts";

let db: DatabaseSync | null = null;

export function banco(): DatabaseSync {
  if (db) return db;
  const arquivo = process.env.REDATOR_DB || resolve(RAIZ, ambiente().falso ? "data/simulacao.db" : "data/redator.db");
  if (arquivo !== ":memory:") mkdirSync(resolve(arquivo, ".."), { recursive: true });
  db = new DatabaseSync(arquivo);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  migrar(db);
  return db;
}

export function fecharBanco(): void {
  db?.close();
  db = null;
}

function migrar(d: DatabaseSync): void {
  d.exec(`
    CREATE TABLE IF NOT EXISTS estado (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);

    -- Desempenho no Google (Search Console), por dia, busca e página.
    CREATE TABLE IF NOT EXISTS metricas (
      dia TEXT NOT NULL, busca TEXT NOT NULL, pagina TEXT NOT NULL,
      cliques INTEGER NOT NULL, impressoes INTEGER NOT NULL, posicao REAL NOT NULL,
      PRIMARY KEY (dia, busca, pagina)
    );
    CREATE INDEX IF NOT EXISTS metricas_pagina ON metricas(pagina, dia);
    CREATE INDEX IF NOT EXISTS metricas_busca ON metricas(busca, dia);

    -- Cada trabalho (artigo, atualização, fusão, notícia): do rascunho à publicação.
    CREATE TABLE IF NOT EXISTS trabalhos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      criado_em TEXT NOT NULL DEFAULT (datetime('now')),
      tipo TEXT NOT NULL,            -- novo | atualizar | acrescentar | juntar | noticia
      palavra TEXT NOT NULL,
      status TEXT NOT NULL,          -- preparando | aguardando | aprovado | publicado | recusado | erro | simulado
      motivo TEXT,                   -- por que essa pauta (dados)
      pasta TEXT,                    -- data/saida/<pasta>
      alvo_post_id INTEGER,          -- post atualizado ou página principal da fusão
      post_id INTEGER,
      url TEXT,
      plano TEXT,                    -- JSON com tudo o que vai mudar
      nota TEXT,                     -- observação sua ao aprovar/recusar
      erro TEXT,
      publicado_em TEXT,
      revisar_em TEXT,               -- data da revisão de 4 semanas
      revisado INTEGER NOT NULL DEFAULT 0,
      posicao_antes REAL,
      cliques_antes INTEGER
    );

    -- Tudo o que foi feito no site, para histórico e para poder voltar.
    CREATE TABLE IF NOT EXISTS acoes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      em TEXT NOT NULL DEFAULT (datetime('now')),
      trabalho_id INTEGER,
      tipo TEXT NOT NULL,            -- midia | post_criado | post_atualizado | redirecionamento | lixo | link_relacionado | volta
      detalhe TEXT NOT NULL
    );

    -- Custo de cada chamada de IA (para o teto do mês).
    CREATE TABLE IF NOT EXISTS chamadas_ia (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      em TEXT NOT NULL DEFAULT (datetime('now')),
      etapa TEXT NOT NULL, modelo TEXT NOT NULL,
      entrada INTEGER NOT NULL, saida INTEGER NOT NULL, custo_usd REAL NOT NULL
    );

    -- Notícias já vistas (para não escrever duas vezes sobre a mesma).
    CREATE TABLE IF NOT EXISTS noticias_vistas (
      url TEXT PRIMARY KEY, titulo TEXT NOT NULL, fonte TEXT NOT NULL,
      visto_em TEXT NOT NULL DEFAULT (datetime('now')), usada INTEGER NOT NULL DEFAULT 0
    );

    -- Rodadas agendadas já feitas (chave = "semana:2026-W50", "medir:2026-12-11"...).
    CREATE TABLE IF NOT EXISTS rodadas (chave TEXT PRIMARY KEY, em TEXT NOT NULL DEFAULT (datetime('now')), resultado TEXT);

    -- Uma vez por mês: o blog apareceu entre as fontes que uma IA com busca citou para cada pergunta?
    CREATE TABLE IF NOT EXISTS citacoes (
      mes TEXT NOT NULL, pergunta TEXT NOT NULL, em TEXT NOT NULL DEFAULT (datetime('now')),
      citado INTEGER NOT NULL, posicao INTEGER, url_citada TEXT, fontes TEXT NOT NULL,
      PRIMARY KEY (mes, pergunta)
    );

    -- Ideias de vídeo para o YouTube (o sistema sugere; a pessoa grava).
    CREATE TABLE IF NOT EXISTS ideias_video (
      id INTEGER PRIMARY KEY AUTOINCREMENT, em TEXT NOT NULL DEFAULT (datetime('now')),
      titulo TEXT NOT NULL, busca TEXT NOT NULL, gancho TEXT NOT NULL, roteiro TEXT NOT NULL,
      duracao TEXT NOT NULL, artigo TEXT, motivo TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'nova'
    );

    CREATE TABLE IF NOT EXISTS registro (
      id INTEGER PRIMARY KEY AUTOINCREMENT, em TEXT NOT NULL DEFAULT (datetime('now')),
      nivel TEXT NOT NULL, texto TEXT NOT NULL
    );
  `);
}

export function lerEstado(chave: string, padrao = ""): string {
  const r = banco().prepare("SELECT valor FROM estado WHERE chave = ?").get(chave) as { valor: string } | undefined;
  return r?.valor ?? padrao;
}

export function gravarEstado(chave: string, valor: string): void {
  banco().prepare("INSERT INTO estado (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(chave, valor);
}

export function registrar(nivel: "info" | "aviso" | "erro", texto: string): void {
  const linha = `[${new Date().toISOString()}] ${nivel.toUpperCase()} ${texto}`;
  if (nivel === "erro") console.error(linha);
  else console.log(linha);
  try {
    banco().prepare("INSERT INTO registro (nivel, texto) VALUES (?, ?)").run(nivel, texto.slice(0, 4000));
  } catch {
    /* o registro nunca derruba o trabalho */
  }
}

export function acao(trabalhoId: number | null, tipo: string, detalhe: unknown): void {
  banco().prepare("INSERT INTO acoes (trabalho_id, tipo, detalhe) VALUES (?, ?, ?)").run(trabalhoId, tipo, JSON.stringify(detalhe));
}

export interface Trabalho {
  id: number;
  criado_em: string;
  tipo: string;
  palavra: string;
  status: string;
  motivo: string | null;
  pasta: string | null;
  alvo_post_id: number | null;
  post_id: number | null;
  url: string | null;
  plano: string | null;
  nota: string | null;
  erro: string | null;
  publicado_em: string | null;
  revisar_em: string | null;
  revisado: number;
  posicao_antes: number | null;
  cliques_antes: number | null;
}

export function trabalho(id: number): Trabalho {
  const t = banco().prepare("SELECT * FROM trabalhos WHERE id = ?").get(id) as unknown as Trabalho | undefined;
  if (!t) throw new Error(`Trabalho ${id} não existe`);
  return t;
}

export function atualizarTrabalho(id: number, campos: Partial<Trabalho>): void {
  const chaves = Object.keys(campos);
  if (!chaves.length) return;
  const sql = `UPDATE trabalhos SET ${chaves.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`;
  banco().prepare(sql).run(...(chaves.map((k) => (campos as Record<string, unknown>)[k] ?? null) as (string | number | null)[]), id);
}
