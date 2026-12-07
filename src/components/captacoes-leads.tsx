import { lazy, Suspense } from "react";
import { Link } from "@tanstack/react-router";
import { Gamepad2, Handshake, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { useMyRole } from "@/lib/permissions";
import { isCeoPlus } from "@/lib/permissoes-regras";

const CaptacaoEmCaptacoes = lazy(() =>
  import("@/avancado/captacao-em-captacoes").then((m) => ({ default: m.CaptacaoEmCaptacoes })),
);

/** Atalhos no topo de Captações: reuniões/vagas ou leads (tropas e organizações). */
export function CaptacoesTroca({ atual }: { atual: "reunioes" | "leads" }) {
  return (
    <div className="segmentos" role="group" aria-label="Partes de Captações">
      <Link to="/captacoes" aria-pressed={atual === "reunioes"} className="inline-flex items-center gap-1.5">
        <Handshake className="size-3.5" /> Reuniões e vagas
      </Link>
      <Link to="/captacoes/leads" aria-pressed={atual === "leads"} className="inline-flex items-center gap-1.5">
        <Gamepad2 className="size-3.5" /> Leads
      </Link>
    </div>
  );
}

/** /captacoes/leads: a Captação de tropas e organizações (antes no HOST AVANÇADO). Só CEO e Founder. */
export function CaptacoesLeads() {
  const { data: role, isLoading } = useMyRole();
  if (isLoading) {
    return (
      <div className="pagina flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Carregando...
      </div>
    );
  }
  if (!isCeoPlus(role)) {
    return (
      <div className="pagina">
        <PageHeader title="Leads" subtitle="Os leads de tropas e organizações são só para CEO e Founder." />
      </div>
    );
  }
  return (
    <>
      <div className="pagina !pb-0">
        <CaptacoesTroca atual="leads" />
      </div>
      <Suspense
        fallback={
          <div className="grid place-items-center py-24 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        }
      >
        <CaptacaoEmCaptacoes />
      </Suspense>
    </>
  );
}
