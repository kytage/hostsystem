import { supabase } from "@/integrations/supabase/client";
import { ROLE_LABELS, ROLE_ORDER, type AppRole } from "@/lib/roles";
import type { EquipeUser } from "@/lib/equipe-merge";

/**
 * Planilha "HOST — Equipe (painel)" no Google Sheets: uma cópia da aba Equipe, sempre igual ao painel.
 *
 * O painel manda a lista para um script da própria planilha (Apps Script publicado como app da web).
 * O script confere no Supabase se quem mandou está logado e é Coordinator+ antes de gravar; por isso
 * o envio leva o login da pessoa (o token da sessão) e nenhuma chave secreta fica no código.
 */
export const PLANILHA_EQUIPE = {
  id: "1fH2x6Vam79iP76nFyCarz41t3zFcg-06RMUdr78TbdU",
  /** endereço do app da web do script (Implantar → Nova implantação → App da Web) */
  webApp: "https://script.google.com/macros/s/AKfycbwcTXTAsUi1fixA7m0wzo-Q0zxiAmLPNv-zAVIzOZA6zYynRno56WtpwKgSLhVG7RO-tQ/exec",
};

export const urlPlanilhaEquipe = `https://docs.google.com/spreadsheets/d/${PLANILHA_EQUIPE.id}/edit`;
export const urlPlanilhaEquipeEmbutida = `https://docs.google.com/spreadsheets/d/${PLANILHA_EQUIPE.id}/edit?rm=minimal`;

/** Mesma cor de cada cargo da tabela da Equipe (faixa do grupo e traço do ID HOST). */
export const COR_CARGO: Record<AppRole, string> = {
  founder: "#e5231b",
  c_level: "#f5b301",
  direcao: "#fb923c",
  coordinator: "#f43f5e",
  manager: "#a855f7",
  head_moderator: "#3b82f6",
  staff: "#22c55e",
  support: "#14b8a6",
  contributor: "#94a3b8",
  dev: "#64748b",
};

export interface GrupoPlanilha {
  cargo: string;
  cor: string;
  pessoas: { hostId: string; nome: string; discord: string; areas: string; ultimoLogin: string }[];
}

function dataHora(valor: string | null): string {
  if (!valor) return "";
  const d = new Date(valor);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** A lista da Equipe agrupada por cargo, na ordem da hierarquia, como a tabela do painel. */
export function montarGrupos(usuarios: EquipeUser[], areaLabel: (a: string) => string): GrupoPlanilha[] {
  return ROLE_ORDER.map((role) => ({
    cargo: ROLE_LABELS[role],
    cor: COR_CARGO[role],
    pessoas: usuarios
      .filter((u) => u.role === role)
      .sort((a, b) => a.username.localeCompare(b.username, "pt-BR"))
      .map((u) => ({
        hostId: u.host_id || "",
        nome: u.username,
        discord: u.discord_id || "",
        areas: u.areas
          .map((a) => ((u.areaNiveis ?? {})[a] === "lider" ? `★ ${areaLabel(a)}` : areaLabel(a)))
          .join("  ·  "),
        ultimoLogin: dataHora(u.last_sign_in_at),
      })),
  })).filter((g) => g.pessoas.length > 0);
}

/** Uma "impressão digital" da lista: muda quando algo da Equipe muda (para só reenviar quando preciso). */
export function assinaturaGrupos(grupos: GrupoPlanilha[]): string {
  const texto = JSON.stringify(grupos.map((g) => [g.cargo, g.pessoas.map((p) => [p.hostId, p.nome, p.discord, p.areas])]));
  let h = 0;
  for (let i = 0; i < texto.length; i++) h = (Math.imul(31, h) + texto.charCodeAt(i)) | 0;
  return String(h);
}

export interface ResultadoSincronia {
  ok: boolean;
  erro?: string;
  em?: string;
}

/** Envia a lista para a planilha. Só funciona para Coordinator+ (o script confere). */
export async function sincronizarPlanilhaEquipe(grupos: GrupoPlanilha[], por: string): Promise<ResultadoSincronia> {
  if (!PLANILHA_EQUIPE.webApp) return { ok: false, erro: "planilha ainda não conectada" };
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const apikey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined;
  if (!token || !apikey) return { ok: false, erro: "sem login" };
  const total = grupos.reduce((s, g) => s + g.pessoas.length, 0);
  try {
    // text/plain evita a checagem prévia de CORS, que o Apps Script não responde
    const resposta = await fetch(PLANILHA_EQUIPE.webApp, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ token, apikey, grupos, total, por }),
      redirect: "follow",
    });
    const corpo = (await resposta.json()) as ResultadoSincronia;
    return corpo.ok ? { ok: true, em: corpo.em ?? new Date().toISOString() } : { ok: false, erro: corpo.erro ?? "falhou" };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "falhou" };
  }
}
