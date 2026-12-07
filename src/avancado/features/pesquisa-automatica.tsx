// Situação da pesquisa automática de organizações (roda de hora em hora pelo Claude, no PC do Henrique,
// e grava aqui com scripts/captacao-orgs.ts). Mostra quando foi a última e o que ela trouxe.
import { useQuery } from "@tanstack/react-query";
import { Radar } from "lucide-react";
import { api } from "@/avancado/lib/api";

/** Gravado em avancado_config ao fim de cada rodada da pesquisa. */
export const CHAVE_PESQUISA_ORGS = "leads_orgs_ultima";

type Ultima = {
  quando: string;
  resumo: string;
  por?: string;
  nomes?: string[];
  esquentaram?: string[];
} | null;

export function PesquisaAutomatica() {
  const { data: ultima } = useQuery({
    queryKey: ["config", CHAVE_PESQUISA_ORGS],
    queryFn: async () =>
      ((await api.get<Record<string, unknown>>("/config"))[CHAVE_PESQUISA_ORGS] ?? null) as Ultima,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });
  const quando = ultima?.quando
    ? new Date(ultima.quando).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;
  const atrasada = ultima?.quando
    ? Date.now() - new Date(ultima.quando).getTime() > 3 * 3_600_000
    : false;
  const dica = [
    "Pesquisa de organizações de hora em hora (Instagram, TikTok, X/Twitter, YouTube, Kick, Discord público).",
    "Roda pelo Claude no computador do Henrique: precisa do PC ligado e do app do Claude aberto.",
    ultima?.resumo ? `Última: ${ultima.resumo}` : "",
    ultima?.nomes?.length ? `Novas: ${ultima.nomes.join(", ")}` : "",
    ultima?.esquentaram?.length ? `Esquentaram: ${ultima.esquentaram.join(", ")}` : "",
    atrasada ? "Mais de 3 horas sem rodar: confira se o PC e o app do Claude estão ligados." : "",
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-tx-3" title={dica}>
      <Radar className="size-3.5" aria-hidden />
      {quando ? (
        <>
          Pesquisa de hora em hora · última {quando}
          {ultima?.resumo ? ` · ${ultima.resumo}` : ""}
          {atrasada && <span className="vencido font-medium"> · parada</span>}
        </>
      ) : (
        "Pesquisa de hora em hora: ainda não rodou"
      )}
    </span>
  );
}
