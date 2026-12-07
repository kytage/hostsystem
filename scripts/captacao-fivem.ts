// Robô das 8h da Captação: puxa os servidores brasileiros da lista pública do FiveM e grava os
// novos leads (tropas e cidades) na Captação, em Triagem. Faz o mesmo que o botão
// "Puxar leads do FiveM" (src/lib/captacao-fivem.ts).
//
// Roda no GitHub todo dia (.github/workflows/captacao-fivem.yml) com:
//   SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (segredos do repositório no GitHub)
// Teste sem tocar no banco do site: npx tsx scripts/captacao-fivem.ts --teste
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { usarClienteDeTeste } from "@/avancado/servidor/banco";
import { criarBancoFalso } from "@/avancado/servidor/banco-falso";
import { atender } from "@/avancado/servidor/rotas";
import { puxarLeadsFivem, resumoPuxada } from "@/lib/captacao-fivem";

const teste = process.argv.includes("--teste");

let cliente: SupabaseClient;
if (teste) {
  cliente = criarBancoFalso().cliente as unknown as SupabaseClient;
  console.log("MODO TESTE: banco falso em memória, nada é gravado no site.");
} else {
  const url = process.env.SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) {
    console.error("Faltam SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (segredos do repositório no GitHub).");
    process.exit(1);
  }
  cliente = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
}
usarClienteDeTeste(cliente);

const r = await puxarLeadsFivem(
  (lote) =>
    atender("POST", "/leads/importar", { formato: "json", conteudo: lote, simular: false, origem: "lista_fivem", triagem: "pendente" }) as Promise<{
      novos: { nome: string }[];
      duplicados: unknown[];
      erros: unknown[];
    }>,
  (p) => {
    if (p.etapa !== "fichas" || p.feitos % 100 === 0 || p.feitos === p.total) console.log(p.texto);
  },
);
const resumo = resumoPuxada(r);
await atender("PUT", "/config/leads_fivem_ultima", { valor: { quando: new Date().toISOString(), resumo, por: "robô das 8h" } });
console.log(resumo);
if (r.erros) console.log(`${r.erros} servidores não entraram por erro de dado.`);
if (teste) console.log("Exemplos de novos:", r.nomesNovos.slice(0, 15).join(" | "));
