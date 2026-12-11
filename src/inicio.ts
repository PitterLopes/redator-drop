// Liga o Redator Drop: painel + relógio. É isto que o agendador do sistema (launchd) mantém rodando.
import { ambiente, blog } from "./config.ts";
import { banco, registrar } from "./db.ts";
import { iniciarPainel } from "./painel/servidor.ts";
import { iniciarRotina } from "./rotina.ts";

blog();
banco();
const a = ambiente();
registrar("info", `Redator Drop ligado (modo ${a.modo}${a.publicarDeVerdade ? ", publicação permitida no .env" : ", sem publicar"}${a.falso ? ", dados de mentira" : ""})`);
iniciarPainel();
iniciarRotina();
