// Grava na Captação do site (hostgg.dev/captacoes/leads, Triagem) as organizações achadas pela
// pesquisa de hora em hora (tarefa agendada do Claude "host-radar-orgs", no PC do Henrique).
// Usa a mesma importação do site: quem já está na Captação (mesmo nome, Instagram, Discord...)
// não entra de novo. Mas se uma organização que JÁ está lá postou sinal novo (ex.: "procuro cidade"),
// ela esquenta: a temperatura, o sinal e a data são atualizados, a prova entra nas evidências e,
// se tinha sido descartada e o sinal é quente, ela volta para a Triagem.
//
// Uso (da pasta do hostsystem):
//   npx tsx scripts/captacao-orgs.ts <arquivo.json>           grava no site
//   npx tsx scripts/captacao-orgs.ts <arquivo.json> --teste   só mostra o que entraria
// O arquivo é uma lista de oportunidades (nome, tipo, links, evidencias...).
// A conexão com o banco vem do .env (SUPABASE_DB_URL); nada dela é mostrado na tela.
import fs from "node:fs";
import postgres from "postgres";
import type { SupabaseClient } from "@supabase/supabase-js";
import { usarClienteDeTeste } from "@/avancado/servidor/banco";
import { criarBancoFalso } from "@/avancado/servidor/banco-falso";
import { atender } from "@/avancado/servidor/rotas";
import { PESO_TEMPERATURA, temperaturaAtual, temperaturaDoTexto } from "@/avancado/shared/dominio";

const arquivo = process.argv.slice(2).find((a) => !a.startsWith("--"));
const teste = process.argv.includes("--teste");
if (!arquivo) {
  console.error("Diga o arquivo: npx tsx scripts/captacao-orgs.ts <arquivo.json>");
  process.exit(1);
}
const lista = JSON.parse(fs.readFileSync(arquivo, "utf8").replace(/^﻿/, ""));
const itens: Record<string, unknown>[] = Array.isArray(lista) ? lista : [];

const env = Object.fromEntries(
  fs
    .readFileSync(".env", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [
        l.slice(0, i).trim(),
        l
          .slice(i + 1)
          .trim()
          .replace(/^"|"$/g, ""),
      ];
    }),
);
if (!env.SUPABASE_DB_URL) {
  console.error("Falta SUPABASE_DB_URL no .env do hostsystem.");
  process.exit(1);
}
const sql = postgres(env.SUPABASE_DB_URL, { ssl: "require", max: 1, onnotice: () => {} });

const agoraIso = new Date().toISOString();
const quando = new Date().toLocaleString("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

try {
  // 1) a Captação de hoje (só o que serve para achar repetidos)
  // "select *": funciona antes e depois das colunas de temperatura existirem no banco
  const existentes = await sql`select * from avancado_leads`;
  const porId = new Map(existentes.map((l) => [String(l.id), l]));
  const banco = criarBancoFalso();
  banco.tabelas.set(
    "avancado_leads",
    existentes.map((l) => ({ id: l.id, nome: l.nome, etapa: l.etapa, chaves: l.chaves })),
  );
  const jaTinha = new Set(existentes.map((l) => String(l.id)));
  usarClienteDeTeste(banco.cliente as unknown as SupabaseClient);

  // 2) a mesma importação do site, num banco em memória
  const r = (await atender("POST", "/leads/importar", {
    formato: "json",
    conteudo: itens,
    simular: false,
    origem: "radar_diario",
    triagem: "pendente",
  })) as {
    novos: { nome: string }[];
    duplicados: { nome: string }[];
    erros: { linha: number; erro: string }[];
  };

  // 3) só as linhas novas vão para o banco do site
  const novas: [string, Record<string, unknown>[]][] = [
    [
      "avancado_leads",
      (banco.tabelas.get("avancado_leads") ?? []).filter((l) => !jaTinha.has(String(l.id))),
    ],
    ["avancado_lead_evidencias", banco.tabelas.get("avancado_lead_evidencias") ?? []],
    ["avancado_lead_contatos", banco.tabelas.get("avancado_lead_contatos") ?? []],
    ["avancado_historico", banco.tabelas.get("avancado_historico") ?? []],
  ];
  // 4) quem já estava e mandou sinal novo esquenta
  const hojeSp = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  type Esquentar = {
    id: string;
    nome: string;
    mudancas: Record<string, unknown>;
    evidencias: Record<string, unknown>[];
    resumo: string;
  };
  const esquentar: Esquentar[] = [];
  for (const d of r.duplicados as { nome: string; existente?: { id?: string } }[]) {
    const atual = d.existente?.id ? porId.get(String(d.existente.id)) : undefined;
    const item = itens.find((i) => String(i.nome ?? "").trim() === d.nome);
    if (!atual || !item) continue;
    const sinalTexto = String(item.temperatura_motivo || item.indicio || "");
    const novaT = String(item.temperatura || temperaturaDoTexto(sinalTexto));
    if (novaT !== "quente" && novaT !== "morna") continue;
    const novoSinal = String(item.sinal_em || hojeSp).slice(0, 10);
    const tAtual = temperaturaAtual({ temperatura: atual.temperatura, sinal_em: atual.sinal_em });
    const maisQuente = (PESO_TEMPERATURA[novaT] ?? 3) < (PESO_TEMPERATURA[tAtual] ?? 3);
    const mesmoMaisNovo = novaT === tAtual && novoSinal > String(atual.sinal_em ?? "");
    if (!maisQuente && !mesmoMaisNovo) continue;
    const mudancas: Record<string, unknown> = {
      temperatura: novaT,
      temperatura_motivo: sinalTexto.slice(0, 300),
      sinal_em: novoSinal,
      atualizado_em: agoraIso,
    };
    if (item.indicio) {
      mudancas.indicio = String(item.indicio).slice(0, 500);
      if (item.indicio_confianca) mudancas.indicio_confianca = item.indicio_confianca;
    }
    if (novaT === "quente" && atual.triagem === "descartado") {
      mudancas.triagem = "pendente";
      const alertas = Array.isArray(atual.alertas) ? (atual.alertas as string[]) : [];
      mudancas.alertas = [
        ...alertas,
        `Voltou para a Triagem em ${quando}: sinal quente novo (tinha sido descartada).`,
      ];
    }
    const evidencias = (
      Array.isArray(item.evidencias) ? (item.evidencias as Record<string, unknown>[]) : []
    )
      .filter((e) => e?.url)
      .map((e) => ({
        id: crypto.randomUUID(),
        lead_id: atual.id,
        url: e.url,
        data: e.data ?? null,
        descricao: String(e.descricao ?? "").slice(0, 1000),
        classificacao: e.classificacao ?? "fato",
        verificado: !!e.verificado,
        como_verificou: String(e.como_verificou ?? ""),
        criado_em: agoraIso,
      }));
    esquentar.push({
      id: String(atual.id),
      nome: d.nome,
      mudancas,
      evidencias,
      resumo: `${tAtual || "sem temperatura"} → ${novaT}: ${sinalTexto.slice(0, 200)}`,
    });
  }

  let resumo =
    `${r.novos.length} novas organizações (${r.duplicados.length} já estavam na Captação)` +
    (esquentar.length ? `, ${esquentar.length} esquentaram` : "");

  if (teste) {
    console.log(`TESTE (nada gravado): ${resumo}`);
    for (const [t, ls] of novas) console.log(`  ${t}: ${ls.length} linha(s)`);
    for (const e of esquentar)
      console.log(
        `  esquentaria: ${e.nome} (${e.resumo})${e.mudancas.triagem ? " e voltaria para a Triagem" : ""}`,
      );
  } else {
    const tipos = new Map<string, string>();
    for (const c of await sql`select table_name, column_name, data_type from information_schema.columns
      where table_schema = 'public' and table_name in ('avancado_leads','avancado_lead_evidencias','avancado_lead_contatos','avancado_historico','avancado_config')`)
      tipos.set(`${c.table_name}.${c.column_name}`, String(c.data_type));
    const preparar = (tabela: string, linha: Record<string, unknown>) => {
      const saida: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(linha)) {
        const tipo = tipos.get(`${tabela}.${k}`);
        if (!tipo) continue; // coluna que não existe no banco fica de fora
        saida[k] = tipo === "jsonb" || tipo === "json" ? sql.json((v ?? null) as never) : v;
      }
      return saida;
    };
    // antes da migração da temperatura (20261231130000) não há onde gravar o "esquentou"
    if (!tipos.has("avancado_leads.temperatura") && esquentar.length) {
      console.log(
        `Aviso: ${esquentar.length} esquentariam, mas o banco ainda não tem a coluna de temperatura.`,
      );
      esquentar.length = 0;
      resumo = resumo.replace(/, \d+ esquentaram$/, "");
    }
    await sql.begin(async (t) => {
      for (const [tabela, linhas] of novas) {
        for (const l of linhas) {
          const p = preparar(tabela, l);
          await t`insert into ${t(tabela)} ${t(p)}`;
        }
      }
      for (const e of esquentar) {
        const p = preparar("avancado_leads", e.mudancas);
        await t`update avancado_leads set ${t(p)} where id = ${e.id}`;
        const urls = new Set(
          (await t`select url from avancado_lead_evidencias where lead_id = ${e.id}`).map((x) =>
            String(x.url),
          ),
        );
        for (const ev of e.evidencias) {
          if (urls.has(String(ev.url))) continue;
          await t`insert into avancado_lead_evidencias ${t(preparar("avancado_lead_evidencias", ev))}`;
        }
        await t`insert into avancado_historico ${t(
          preparar("avancado_historico", {
            id: crypto.randomUUID(),
            quando: agoraIso,
            entidade: "lead",
            entidade_id: e.id,
            acao: "esquentou",
            resumo: e.resumo.slice(0, 500),
            autor: "pesquisa automática",
          }),
        )}`;
      }
      const valor = {
        quando: agoraIso,
        resumo,
        por: "pesquisa de hora em hora",
        nomes: r.novos.map((n) => n.nome).slice(0, 30),
        esquentaram: esquentar.map((e) => e.nome).slice(0, 30),
      };
      await t`insert into avancado_config ${t(preparar("avancado_config", { chave: "leads_orgs_ultima", valor }))}
        on conflict (chave) do update set valor = excluded.valor`;
    });
    console.log(`Gravado em ${quando}: ${resumo}`);
  }
  if (r.novos.length) console.log("Novas:", r.novos.map((n) => n.nome).join(" | "));
  if (r.duplicados.length) console.log("Já estavam:", r.duplicados.map((n) => n.nome).join(" | "));
  if (esquentar.length && !teste)
    console.log("Esquentaram:", esquentar.map((e) => `${e.nome} (${e.resumo})`).join(" | "));
  if (r.erros.length)
    console.log("Com erro:", r.erros.map((e) => `linha ${e.linha}: ${e.erro}`).join(" | "));
} finally {
  await sql.end();
}
