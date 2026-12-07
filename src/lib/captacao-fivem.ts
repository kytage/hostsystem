/**
 * Captação automática pela lista pública do FiveM (servers.fivem.net, bandeira do Brasil).
 * Baixa a lista, fica com os servidores brasileiros que têm jogador online, abre a ficha de
 * cada um (onde ficam Discord, Instagram, TikTok, site e dono) e monta as oportunidades.
 * Tropas/PvP viram "Tropa / PvP"; as outras cidades viram "Cidade (servidor)".
 * Quem já está na Captação (mesmo nome, mesmo Discord/Instagram ou mesmo código do FiveM)
 * não entra de novo. Tudo entra em "Triagem" (para olhar).
 *
 * Usado pelo botão "Puxar leads do FiveM" (CEO+) e pelo robô das 8h
 * (scripts/captacao-fivem.ts, rodado pelo GitHub em .github/workflows/captacao-fivem.yml).
 */
import {
  ENDERECO_LISTA_FIVEM,
  donoDoServidor,
  ehBrasileiro,
  lerListaFivem,
  nomeCurtoFivem,
  redesDoServidor,
  tipoDoServidor,
  type ServidorFivem,
} from "@/lib/fivem-lista";

const FICHA = "https://frontend.cfx-services.net/api/servers/single/";

export interface Progresso {
  etapa: "lista" | "fichas" | "salvando" | "pronto";
  feitos: number;
  total: number;
  texto: string;
}

export interface ResultadoPuxada {
  brasileiros: number;
  comJogadores: number;
  tropas: number;
  cidades: number;
  novos: number;
  jaExistiam: number;
  erros: number;
  nomesNovos: string[];
}

/** Lê a ficha completa de um servidor (as redes ficam nela, não na lista). */
async function completar(s: ServidorFivem, buscar: typeof fetch): Promise<ServidorFivem> {
  try {
    const r = await buscar(`${FICHA}${s.codigo}`);
    if (!r.ok) return s;
    const j = (await r.json()) as { Data?: { vars?: Record<string, unknown> } };
    const vars: Record<string, string> = { ...s.vars };
    for (const [k, v] of Object.entries(j.Data?.vars ?? {})) vars[k] = String(v ?? "");
    return { ...s, vars };
  } catch {
    return s;
  }
}

const hojeBr = () => new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** Uma oportunidade (o mesmo formato da importação da Captação). */
export function oportunidadeDoServidor(s: ServidorFivem) {
  const tipo = tipoDoServidor(s);
  const redes = redesDoServidor(s);
  const links = redes.map((r) => ({ url: r.url, rotulo: r.rotulo }));
  const temDiscord = links.some((l) => /discord/i.test(l.url));
  const dono = donoDoServidor(s);
  const data = hojeBr();
  const prioridade = tipo === "tropa" ? (s.jogadores >= 50 ? "alta" : "media") : s.jogadores >= 300 ? "media" : "baixa";
  return {
    nome: nomeCurtoFivem(s.nomeLimpo).slice(0, 120) || s.codigo,
    tipo,
    descricao: s.descricao.slice(0, 500),
    plataforma: temDiscord ? "discord" : "fivem",
    links,
    cidade_atual: tipo === "tropa" ? `Servidor próprio no FiveM (cfx.re/join/${s.codigo})` : "",
    cidade_confianca: tipo === "tropa" ? "confirmada" : "desconhecida",
    lider: dono,
    tamanho: s.jogadores,
    tamanho_texto: `${s.jogadores} jogadores online na lista do FiveM em ${data} (de ${s.vagas} vagas)`,
    tamanho_confianca: "estimativa",
    estilo: tipo === "tropa" ? "pvp" : "desconhecido",
    motivo_host:
      tipo === "tropa"
        ? "Tropa/PvP com servidor próprio: pode trazer jogadores para a HOST."
        : "Outra cidade: dá para procurar organizações e criadores que jogam lá.",
    prioridade,
    origem: "lista_fivem",
    etapa: "descoberta",
    triagem: "pendente",
    tags: ["fivem", tipo, ...s.tags.slice(0, 6)].filter((t, i, a) => a.indexOf(t) === i),
    observacoes: `Achado automaticamente na lista do FiveM em ${data}. Título no FiveM: "${s.nomeLimpo.slice(0, 200)}". Dados públicos do servidor; confira antes de abordar.`,
  };
}

/** Baixa a lista do FiveM e monta as oportunidades dos servidores brasileiros com gente online. */
export async function montarOportunidadesFivem(
  aoAndar: (p: Progresso) => void = () => {},
  buscar: typeof fetch = fetch,
): Promise<{ itens: ReturnType<typeof oportunidadeDoServidor>[]; brasileiros: number }> {
  aoAndar({ etapa: "lista", feitos: 0, total: 0, texto: "Baixando a lista do FiveM..." });
  const r = await buscar(ENDERECO_LISTA_FIVEM);
  if (!r.ok) throw new Error(`A lista do FiveM não respondeu (${r.status}).`);
  const todos = lerListaFivem(new Uint8Array(await r.arrayBuffer()));
  const br = todos.filter(ehBrasileiro);
  const ativos = br.filter((s) => s.jogadores > 0).sort((a, b) => b.jogadores - a.jogadores);
  const completos: ServidorFivem[] = new Array(ativos.length);
  let feitos = 0;
  const LADO = 8;
  await Promise.all(
    Array.from({ length: LADO }, async (_, w) => {
      for (let i = w; i < ativos.length; i += LADO) {
        completos[i] = await completar(ativos[i]!, buscar);
        feitos++;
        if (feitos % 20 === 0 || feitos === ativos.length)
          aoAndar({ etapa: "fichas", feitos, total: ativos.length, texto: `Lendo a ficha dos servidores: ${feitos} de ${ativos.length}` });
      }
    }),
  );
  return { itens: completos.map(oportunidadeDoServidor), brasileiros: br.length };
}

type Importar = (lote: unknown[]) => Promise<{ novos: { nome: string }[]; duplicados: unknown[]; erros: unknown[] }>;

/** Puxa tudo e grava em lotes (o importador da Captação pula quem já existe). */
export async function puxarLeadsFivem(
  importar: Importar,
  aoAndar: (p: Progresso) => void = () => {},
  buscar: typeof fetch = fetch,
): Promise<ResultadoPuxada> {
  const { itens, brasileiros } = await montarOportunidadesFivem(aoAndar, buscar);
  const res: ResultadoPuxada = {
    brasileiros,
    comJogadores: itens.length,
    tropas: itens.filter((i) => i.tipo === "tropa").length,
    cidades: itens.filter((i) => i.tipo === "cidade").length,
    novos: 0,
    jaExistiam: 0,
    erros: 0,
    nomesNovos: [],
  };
  // tropas primeiro: são o foco
  const ordem = [...itens.filter((i) => i.tipo === "tropa"), ...itens.filter((i) => i.tipo !== "tropa")];
  const LOTE = 50;
  for (let i = 0; i < ordem.length; i += LOTE) {
    aoAndar({ etapa: "salvando", feitos: i, total: ordem.length, texto: `Salvando na Captação: ${i} de ${ordem.length}` });
    const r = await importar(ordem.slice(i, i + LOTE));
    res.novos += r.novos.length;
    res.jaExistiam += r.duplicados.length;
    res.erros += r.erros.length;
    res.nomesNovos.push(...r.novos.map((n) => n.nome));
  }
  aoAndar({ etapa: "pronto", feitos: ordem.length, total: ordem.length, texto: "Pronto." });
  return res;
}

/** Texto curto do resultado, para o aviso e para o histórico da automação. */
export function resumoPuxada(r: ResultadoPuxada): string {
  return `${r.novos} novos (${r.jaExistiam} já estavam na Captação) de ${r.comJogadores} servidores brasileiros com gente online: ${r.tropas} tropas/PvP e ${r.cidades} cidades.`;
}
