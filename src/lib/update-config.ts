import { supabase } from "@/integrations/supabase/client";

/**
 * Tela UPDATE (Coordinator+): nome da versão no topo (ex.: "HOST 3.1"), checklist da lateral
 * e "Limpar" (CEO+), que arquiva os projetos e o checklist com o nome da versão.
 * Tabelas: supabase/migrations/20261231120000_registros_e_update.sql.
 */

export const NOME_PADRAO_UPDATE = "HOST 3.0";

export interface ItemChecklistUpdate {
  id: string;
  texto: string;
  feito: boolean;
}

// As tabelas novas ainda não estão nos tipos gerados do Supabase.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export async function fetchNomeUpdate(): Promise<string> {
  const { data, error } = await db.from("update_config").select("valor").eq("chave", "nome").maybeSingle();
  if (error) throw error;
  return (data?.valor as string | undefined)?.trim() || NOME_PADRAO_UPDATE;
}

export async function salvarNomeUpdate(nome: string): Promise<void> {
  const valor = nome.trim();
  if (!valor) throw new Error("Escreva um nome.");
  const { error } = await db
    .from("update_config")
    .upsert({ chave: "nome", valor, atualizado_em: new Date().toISOString() }, { onConflict: "chave" });
  if (error) throw error;
}

export async function fetchChecklistUpdate(): Promise<ItemChecklistUpdate[]> {
  const { data, error } = await db
    .from("update_checklist")
    .select("id, texto, feito")
    .is("arquivado_em", null)
    .order("criado_em", { ascending: true });
  if (error) throw error;
  return (data ?? []) as ItemChecklistUpdate[];
}

export async function addItemChecklistUpdate(texto: string): Promise<void> {
  const { error } = await db.from("update_checklist").insert({ texto: texto.trim() });
  if (error) throw error;
}

export async function marcarItemChecklistUpdate(id: string, feito: boolean): Promise<void> {
  const { error } = await db.from("update_checklist").update({ feito }).eq("id", id);
  if (error) throw error;
}

export async function removerItemChecklistUpdate(id: string): Promise<void> {
  const { error } = await db.from("update_checklist").delete().eq("id", id);
  if (error) throw error;
}

/** Arquiva todos os projetos e o checklist atuais. Só CEO ou Founder (o banco confere). */
export async function limparUpdate(): Promise<number> {
  const { data, error } = await db.rpc("limpar_update");
  if (error) throw error;
  return Number(data ?? 0);
}
