/**
 * Leitura das logs para o /registros (sem banco: dá para testar com node:test).
 * O resto fica em src/lib/registros.ts.
 */

export type TipoRegistro = "vip" | "addcar" | "voucher" | "manual";

export const TIPO_REGISTRO_LABEL: Record<TipoRegistro, string> = {
  vip: "Item VIP",
  addcar: "Addcar",
  voucher: "Voucher do site",
  manual: "Manual",
};

/** Canal da log → tipo de registro. */
export const CANAIS_REGISTRO: Record<string, TipoRegistro> = {
  "infos-players/itemadm-vip": "vip",
  "staffs/addcar": "addcar",
};

/** Um comando que saiu nas logs e ainda não foi registrado. */
export interface ComandoPendente {
  logId: number;
  tipo: TipoRegistro;
  /** passaporte de quem deu o comando ("" quando a log não traz o Responsável) */
  responsavelId: string;
  responsavelNome: string;
  usuario: string;
  detalhe: string;
  em: string;
  mensagem: string;
}

export interface Registro {
  id: string;
  logId: number | null;
  tipo: TipoRegistro;
  responsavelId: string;
  responsavelNome: string;
  usuario: string;
  detalhe: string;
  logEm: string | null;
  motivo: string;
  orgSet: string;
  lote: string | null;
  registradoPor: string | null;
  registradoPorNome: string;
  registradoEm: string;
}

/** Valor de um campo da log ("Responsável: #8 - Julia Pocoto" → "#8 - Julia Pocoto"). */
export function campoDaLog(mensagem: string, campo: string): string {
  const linha = mensagem
    .split("\n")
    .map((l) => l.replace(/\*\*/g, "").trim())
    .find((l) => l.toLowerCase().startsWith(`${campo.toLowerCase()}:`));
  return linha ? linha.slice(campo.length + 1).trim() : "";
}

/** "#8 - Julia Pocoto" → { id: "8", nome: "Julia Pocoto" }. */
export function separarPessoa(valor: string): { id: string; nome: string } {
  const m = valor.match(/^#?\s*(\d+)\s*[-–]\s*(.*)$/);
  if (m) return { id: m[1] ?? "", nome: (m[2] ?? "").trim() };
  return { id: "", nome: valor.trim() };
}

/** Lê uma log de item VIP ou de addcar e separa quem deu, quem recebeu e o quê. */
export function lerComando(log: { id: number; canal: string; mensagem: string; criado_em: string }): ComandoPendente | null {
  const tipo = CANAIS_REGISTRO[log.canal];
  if (!tipo) return null;
  const msg = log.mensagem;
  // "ADDCAR (MANAGER)" (carro dado direto no jogo): as logs antigas não dizem quem fez e ficam
  // fora; as novas, com "Responsável", entram como um addcar normal
  if (tipo === "addcar" && /^\W*ADDCAR\s*\(MANAGER\)/i.test(msg) && !campoDaLog(msg, "Responsável")) return null;
  const resp = separarPessoa(campoDaLog(msg, "Responsável"));
  let detalhe = "";
  if (tipo === "vip") {
    detalhe = campoDaLog(msg, "Item");
  } else {
    const veiculo = campoDaLog(msg, "Veículo");
    const tempo = campoDaLog(msg, "Tempo");
    detalhe = [veiculo, tempo].filter(Boolean).join(" · ");
  }
  return {
    logId: log.id,
    tipo,
    responsavelId: resp.id,
    responsavelNome: resp.nome,
    usuario: campoDaLog(msg, "Usuário"),
    detalhe,
    em: log.criado_em,
    mensagem: msg,
  };
}

/** Nome do item VIP sem a quantidade ("1x novoslot" → "novoslot"). */
export function itemDoDetalhe(detalhe: string): string {
  return detalhe.replace(/^\d+\s*x\s*/i, "").trim();
}

/** Resumo de um lote: "10 Addcar + 3 Voucher do site". */
export function resumoDoLote(regs: Pick<Registro, "tipo">[]): string {
  const ordem: TipoRegistro[] = ["vip", "addcar", "voucher", "manual"];
  return ordem
    .map((t) => [t, regs.filter((r) => r.tipo === t).length] as const)
    .filter(([, n]) => n > 0)
    .map(([t, n]) => `${n} ${TIPO_REGISTRO_LABEL[t]}`)
    .join(" + ");
}
