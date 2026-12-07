import { createFileRoute } from "@tanstack/react-router";
import { CaptacoesLeads } from "@/components/captacoes-leads";

// Captações → Leads, abas de dentro (/captacoes/leads/funil, /triagem, /indicadores).
export const Route = createFileRoute("/_authenticated/captacoes_/leads/$")({
  head: () => ({ meta: [{ title: "Leads — Captações — HOST" }, { name: "robots", content: "noindex" }] }),
  component: CaptacoesLeads,
});
