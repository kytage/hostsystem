// Botão "Puxar leads do FiveM" (só CEO e Founder) e a data da última puxada (o robô das 8h também grava aqui).
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Gamepad2 } from "lucide-react";
import { api } from "@/avancado/lib/api";
import { Botao, aviso } from "@/avancado/ui/kit";
import { confirmar } from "@/avancado/ui/sobrepostos";
import { useMyRole } from "@/lib/permissions";
import { isCeoPlus } from "@/lib/permissoes-regras";
import { puxarLeadsFivem, resumoPuxada, type Progresso } from "@/lib/captacao-fivem";

/** Gravado em avancado_config ao fim de cada puxada (botão ou robô). */
export const CHAVE_ULTIMA_PUXADA = "leads_fivem_ultima";

type Ultima = { quando: string; resumo: string; por: string } | null;

export function PuxarLeadsFivem() {
  const { data: role } = useMyRole();
  const qc = useQueryClient();
  const [andamento, setAndamento] = useState<Progresso | null>(null);
  const { data: ultima } = useQuery({
    queryKey: ["config", CHAVE_ULTIMA_PUXADA],
    queryFn: async () => ((await api.get<Record<string, unknown>>("/config"))[CHAVE_ULTIMA_PUXADA] ?? null) as Ultima,
    staleTime: 60_000,
  });

  const quando = ultima?.quando
    ? new Date(ultima.quando).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : null;
  const legenda = quando ? `Última puxada: ${quando}${ultima?.por ? ` (${ultima.por})` : ""}` : "Robô puxa todo dia às 8h";

  if (!isCeoPlus(role)) return <span className="text-[12px] text-tx-3">{legenda}</span>;

  const puxar = async () => {
    const ok = await confirmar({
      titulo: "Puxar leads do FiveM agora?",
      texto:
        "Vou ler todos os servidores brasileiros da lista pública do FiveM que estão com gente online, com Discord, Instagram e outras redes que eles divulgam. Quem já está na Captação não entra de novo. Os novos caem na Triagem. Leva alguns minutos.",
      confirmar: "Puxar",
    });
    if (!ok) return;
    try {
      const r = await puxarLeadsFivem(
        (lote) =>
          api.post("/leads/importar", { formato: "json", conteudo: lote, simular: false, origem: "lista_fivem", triagem: "pendente" }),
        setAndamento,
      );
      const resumo = resumoPuxada(r);
      await api.put(`/config/${CHAVE_ULTIMA_PUXADA}`, { valor: { quando: new Date().toISOString(), resumo, por: "botão" } }).catch(() => {});
      for (const c of ["leads", "painel", "config"]) void qc.invalidateQueries({ queryKey: [c] });
      aviso.ok(resumo);
    } catch (e) {
      aviso.erro(e instanceof Error ? e.message : "Não consegui puxar a lista do FiveM.");
    } finally {
      setAndamento(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[12px] text-tx-3" title={ultima?.resumo ?? ""}>
        {andamento ? andamento.texto : legenda}
      </span>
      <Botao variante="principal" icone={Gamepad2} carregando={!!andamento} onClick={() => void puxar()}>
        Puxar leads do FiveM
      </Botao>
    </div>
  );
}
