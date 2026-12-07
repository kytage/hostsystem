// A Captação do antigo HOST AVANÇADO, agora dentro de Captações (/captacoes/leads).
// Mesmas telas (Lista, Funil, Triagem, Indicadores) e a mesma gaveta do lead. Só CEO e Founder:
// os dados ficam nas tabelas avancado_*, que o banco só libera para eles.
import { Suspense, lazy, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useGavetaAberta, fecharGaveta } from "@/avancado/lib/gavetas";
import { Carregando } from "@/avancado/ui/kit";
import { ConfirmarHost } from "@/avancado/ui/sobrepostos";
import { GavetaLead } from "@/avancado/features/gaveta-lead";
import "@/avancado/avancado.css";

const Captacao = lazy(() => import("@/avancado/pages/captacao"));

function GavetaDoLead() {
  const g = useGavetaAberta();
  if (!g || g.tipo !== "lead") return null;
  return <GavetaLead key={g.id} id={g.id} inicial={g.inicial} aoFechar={fecharGaveta} />;
}

export function CaptacaoEmCaptacoes() {
  // cache próprio, como no HOST AVANÇADO: as chaves (["leads"]...) não se misturam com as do site
  const [consultas] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: true } } }),
  );
  return (
    <QueryClientProvider client={consultas}>
      <div className="hc-avancado">
        <Suspense fallback={<div className="pagina"><Carregando linhas={5} /></div>}>
          <Captacao />
        </Suspense>
        <GavetaDoLead />
        <ConfirmarHost />
      </div>
    </QueryClientProvider>
  );
}
