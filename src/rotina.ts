// O relógio do Redator Drop: mede todo dia, prepara o artigo no dia marcado, procura notícia, publica o que foi aprovado
// e revisa o que fez 4 semanas antes. Cada rodada acontece uma vez só (fica marcada no banco).
import { gerarIdeiasDeVideo } from "./etapas/videos.ts";
import { medirCitacoes } from "./etapas/citacoes.ts";
import { ambiente, blog } from "./config.ts";
import { atualizarTrabalho, banco, registrar } from "./db.ts";
import { coletar } from "./google/searchconsole.ts";
import { TetoAtingido } from "./ia/openrouter.ts";
import { prepararNoticia, prepararSemana, podeMexerNoSite } from "./etapas/preparar.ts";
import { publicar } from "./etapas/publicar.ts";
import { revisarPublicados } from "./etapas/revisao.ts";

let ocupado = false;

/** Data e hora no fuso do blog. */
export function agoraNoFuso(): { dia: string; diaDaSemana: number; hora: string; semana: string } {
  const fuso = blog().regras.fusoHorario;
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short" })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value]),
  );
  const dia = `${partes.year}-${partes.month}-${partes.day}`;
  const diaDaSemana = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(partes.weekday);
  const hora = `${partes.hour === "24" ? "00" : partes.hour}:${partes.minute}`;
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 3); // quinta-feira da semana (regra ISO)
  const ano = d.getUTCFullYear();
  const primeiraQuinta = new Date(Date.UTC(ano, 0, 4));
  const semanaNum = 1 + Math.round(((d.getTime() - primeiraQuinta.getTime()) / 86400000 - 3 + ((primeiraQuinta.getUTCDay() + 6) % 7)) / 7);
  return { dia, diaDaSemana, hora, semana: `${ano}-S${String(semanaNum).padStart(2, "0")}` };
}

function jaRodou(chave: string): boolean {
  return !!banco().prepare("SELECT 1 FROM rodadas WHERE chave = ?").get(chave);
}

function marcar(chave: string, resultado: string): void {
  banco().prepare("INSERT OR REPLACE INTO rodadas (chave, resultado) VALUES (?, ?)").run(chave, resultado);
}

async function umaVez(chave: string, tarefa: () => Promise<string>): Promise<void> {
  if (jaRodou(chave)) return;
  marcar(chave, "começou");
  try {
    marcar(chave, await tarefa());
  } catch (e) {
    marcar(chave, `erro: ${(e as Error).message}`);
    registrar("erro", `${chave}: ${(e as Error).message}`);
    if (e instanceof TetoAtingido) registrar("aviso", "O teto de gasto do mês foi atingido. O Redator Drop volta no mês que vem ou quando o teto subir no .env.");
  }
}

export async function publicarAprovados(): Promise<number> {
  if (!podeMexerNoSite()) return 0;
  const ids = (banco().prepare("SELECT id FROM trabalhos WHERE status = 'aprovado' ORDER BY id").all() as { id: number }[]).map((r) => r.id);
  for (const id of ids) {
    try {
      await publicar(id);
    } catch {
      /* o erro já ficou no trabalho e no registro */
    }
  }
  return ids.length;
}

/** Uma volta do relógio. Chamada a cada 10 minutos. */
export async function passo(): Promise<void> {
  if (ocupado) return;
  ocupado = true;
  try {
    const r = blog().regras;
    const agora = agoraNoFuso();
    const temGoogle = !!ambiente().googleContaServico || ambiente().falso;
    if (temGoogle) await umaVez(`medir:${agora.dia}`, async () => `${await coletar()} linhas`);
    // Semana começa na segunda. Se o computador estava desligado no dia marcado, a rodada sai no primeiro momento depois, na mesma semana.
    const ordemHoje = (agora.diaDaSemana + 6) % 7;
    const ordemMarcada = (r.diaDaSemana + 6) % 7;
    if (ordemHoje > ordemMarcada || (ordemHoje === ordemMarcada && agora.hora >= r.hora)) {
      await umaVez(`semana:${agora.semana}`, async () => {
        const feitos: string[] = [];
        for (let i = 0; i < r.artigosPorSemana; i++) {
          const id = await prepararSemana();
          if (id) feitos.push(String(id));
        }
        return feitos.length ? `trabalhos ${feitos.join(", ")}` : "sem pauta";
      });
    }
    if (agora.hora >= r.hora && blog().noticias.ativo) await umaVez(`noticias:${agora.dia}`, async () => String((await prepararNoticia()) ?? "nada"));
    if (blog().videos && blog().videos!.ativo !== false) await umaVez(`videos:${agora.semana}`, async () => `${await gerarIdeiasDeVideo()} ideias`);
    await umaVez(`citacoes:${agora.dia.slice(0, 7)}`, () => medirCitacoes(agora.dia.slice(0, 7)));
    await umaVez(`revisao:${agora.dia}`, async () => `${await revisarPublicados()} revisados`);
    await publicarAprovados();
  } finally {
    ocupado = false;
  }
}

export function iniciarRotina(): void {
  // Se o programa foi fechado no meio de um trabalho, ele vira erro para você conferir o site antes de tentar de novo.
  const travados = banco().prepare("SELECT id FROM trabalhos WHERE status IN ('publicando','preparando')").all() as { id: number }[];
  for (const t of travados) atualizarTrabalho(t.id, { status: "erro", erro: "Parou no meio (o computador desligou ou o programa foi fechado). Confira o site antes de tentar de novo." });
  const rodar = () => passo().catch((e) => registrar("erro", `Rotina: ${(e as Error).message}`));
  setTimeout(rodar, 5_000);
  setInterval(rodar, 10 * 60_000);
}

export function estaOcupado(): boolean {
  return ocupado;
}
