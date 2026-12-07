import { supabase } from "@/integrations/supabase/client";
import { getAuthUserData } from "@/lib/auth-cache";
import { getCurrentUsername } from "@/lib/kanban";

/**
 * /registros: controle administrativo dos comandos da staff (Manager+).
 * Cada item VIP (novoslot, trocanome...) e cada addcar que sai nas logs espera um registro
 * com o motivo. Voucher do site e registro manual são lançados à mão. Vários comandos podem
 * ser registrados juntos, com um motivo só (ex.: "ENTREGA DE ORGANIZAÇÃO", set Muni01).
 * Tabela e regras: supabase/migrations/20261231120000_registros_e_update.sql.
 */

import {
  type ComandoPendente,
  type Registro,
  type TipoRegistro,
  lerComando,
} from "@/lib/registros-leitura";
export * from "@/lib/registros-leitura";

// As tabelas novas ainda não estão nos tipos gerados do Supabase.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export async function fetchComandosPendentes(): Promise<ComandoPendente[]> {
  const { data, error } = await db.rpc("registros_logs_pendentes");
  if (error) throw error;
  return ((data ?? []) as { id: number; canal: string; mensagem: string; criado_em: string }[])
    .map(lerComando)
    .filter((c): c is ComandoPendente => c !== null);
}

type RegistroRow = {
  id: string;
  log_id: number | null;
  tipo: TipoRegistro;
  responsavel_id: string;
  responsavel_nome: string;
  usuario: string;
  detalhe: string;
  log_em: string | null;
  motivo: string;
  org_set: string;
  lote: string | null;
  registrado_por: string | null;
  registrado_por_nome: string;
  registrado_em: string;
};

const PAGINA = 1000;

export async function fetchRegistros(): Promise<Registro[]> {
  const linhas: RegistroRow[] = [];
  for (let inicio = 0; ; inicio += PAGINA) {
    const { data, error } = await db
      .from("staff_registros")
      .select("*")
      .order("registrado_em", { ascending: false })
      .order("id", { ascending: true })
      .range(inicio, inicio + PAGINA - 1);
    if (error) throw error;
    linhas.push(...((data ?? []) as RegistroRow[]));
    if (!data || data.length < PAGINA) break;
  }
  return linhas.map((r) => ({
    id: r.id,
    logId: r.log_id,
    tipo: r.tipo,
    responsavelId: r.responsavel_id,
    responsavelNome: r.responsavel_nome,
    usuario: r.usuario,
    detalhe: r.detalhe,
    logEm: r.log_em,
    motivo: r.motivo,
    orgSet: r.org_set,
    lote: r.lote,
    registradoPor: r.registrado_por,
    registradoPorNome: r.registrado_por_nome,
    registradoEm: r.registrado_em,
  }));
}

/** ID HOST (passaporte) de quem está logado: serve para achar "os seus" comandos. */
export async function fetchMeuHostId(): Promise<string> {
  const auth = await getAuthUserData();
  if (!auth.user) return "";
  const { data } = await supabase.from("profiles").select("host_id").eq("id", auth.user.id).maybeSingle();
  return (data?.host_id ?? "").trim();
}

/** Registra um ou vários comandos das logs com o mesmo motivo (vários = um lote). */
export async function registrarComandos(
  comandos: ComandoPendente[],
  motivo: string,
  orgSet: string,
): Promise<void> {
  if (!comandos.length) return;
  const auth = await getAuthUserData();
  if (!auth.user) throw new Error("Entre de novo no site.");
  const nome = await getCurrentUsername();
  const lote = comandos.length > 1 ? crypto.randomUUID() : null;
  const { error } = await db.from("staff_registros").insert(
    comandos.map((c) => ({
      log_id: c.logId,
      tipo: c.tipo,
      responsavel_id: c.responsavelId,
      responsavel_nome: c.responsavelNome,
      usuario: c.usuario,
      detalhe: c.detalhe,
      log_em: c.em,
      motivo: motivo.trim(),
      org_set: orgSet.trim(),
      lote,
      registrado_por: auth.user!.id,
      registrado_por_nome: nome,
    })),
  );
  if (error) {
    if (String(error.code) === "23505") throw new Error("Alguém já registrou um desses comandos. Atualize a lista.");
    throw error;
  }
}

/** Voucher do site ou registro manual (não vem das logs): quem lança é o responsável. */
export async function registrarAvulso(input: {
  tipo: "voucher" | "manual";
  usuario: string;
  detalhe: string;
  motivo: string;
  orgSet: string;
}): Promise<void> {
  const auth = await getAuthUserData();
  if (!auth.user) throw new Error("Entre de novo no site.");
  const [nome, hostId] = await Promise.all([getCurrentUsername(), fetchMeuHostId()]);
  const { error } = await db.from("staff_registros").insert({
    tipo: input.tipo,
    responsavel_id: hostId,
    responsavel_nome: nome,
    usuario: input.usuario.trim(),
    detalhe: input.detalhe.trim(),
    motivo: input.motivo.trim(),
    org_set: input.orgSet.trim(),
    registrado_por: auth.user.id,
    registrado_por_nome: nome,
  });
  if (error) throw error;
}

/** Desfaz um registro (ou o lote inteiro): o comando volta para "Para registrar". */
export async function desfazerRegistros(ids: string[]): Promise<void> {
  const { error } = await db.from("staff_registros").delete().in("id", ids);
  if (error) throw error;
}
