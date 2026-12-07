import { createFileRoute } from "@tanstack/react-router";
import { CaptacoesLeads } from "@/components/captacoes-leads";

// Captações → Leads (tropas e organizações; antes no HOST AVANÇADO). Só CEO e Founder.
export const Route = createFileRoute("/_authenticated/captacoes_/leads/")({
  head: () => ({ meta: [{ title: "Leads — Captações — HOST" }, { name: "robots", content: "noindex" }] }),
  component: CaptacoesLeads,
});
