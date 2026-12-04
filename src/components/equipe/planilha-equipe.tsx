import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, RefreshCw, Sheet } from "lucide-react";
import { toast } from "sonner";
import type { EquipeUser } from "@/lib/equipe-merge";
import {
  PLANILHA_EQUIPE,
  assinaturaGrupos,
  montarGrupos,
  sincronizarPlanilhaEquipe,
  urlPlanilhaEquipe,
  urlPlanilhaEquipeEmbutida,
} from "@/lib/equipe-planilha";

const CHAVE = "host-equipe-planilha";
/** Mesmo sem mudança, reenvia de tempos em tempos (atualiza o "último login"). */
const REENVIO_MS = 15 * 60_000;

interface Estado {
  enviando: boolean;
  em: string | null;
  erro: string | null;
}

function lerSalvo(): { assinatura: string; em: string } | null {
  try {
    return JSON.parse(localStorage.getItem(CHAVE) ?? "null");
  } catch {
    return null;
  }
}

/**
 * Mantém a planilha igual à Equipe: sempre que a lista muda (alguém entra, sai, troca de cargo,
 * de área ou de ID) e quem está na página é Coordinator+, o painel reenvia sozinho, 3 s depois.
 */
export function useSincroniaPlanilha(
  usuarios: EquipeUser[],
  areaLabel: (a: string) => string,
  podeSincronizar: boolean,
  meuNome: string,
) {
  const grupos = useMemo(() => montarGrupos(usuarios, areaLabel), [usuarios, areaLabel]);
  const assinatura = useMemo(() => assinaturaGrupos(grupos), [grupos]);
  const [estado, setEstado] = useState<Estado>({ enviando: false, em: null, erro: null });
  const ultimo = useRef(grupos);
  ultimo.current = grupos;

  useEffect(() => {
    const salvo = lerSalvo();
    if (salvo) setEstado((e) => ({ ...e, em: salvo.em }));
  }, []);

  const sincronizar = useCallback(
    async (avisar: boolean) => {
      if (!podeSincronizar || !PLANILHA_EQUIPE.webApp) return;
      setEstado((e) => ({ ...e, enviando: true, erro: null }));
      const r = await sincronizarPlanilhaEquipe(ultimo.current, meuNome);
      if (r.ok && r.em) {
        localStorage.setItem(CHAVE, JSON.stringify({ assinatura: assinaturaGrupos(ultimo.current), em: r.em }));
        setEstado({ enviando: false, em: r.em, erro: null });
        if (avisar) toast.success("Planilha atualizada.");
      } else {
        setEstado((e) => ({ ...e, enviando: false, erro: r.erro ?? "falhou" }));
        if (avisar) toast.error(`Não consegui atualizar a planilha (${r.erro ?? "erro"}).`);
      }
    },
    [podeSincronizar, meuNome],
  );

  // envio automático quando a lista muda (ou quando o último envio ficou velho)
  useEffect(() => {
    if (!podeSincronizar || grupos.length === 0 || !PLANILHA_EQUIPE.webApp) return;
    const salvo = lerSalvo();
    const velho = !salvo || Date.now() - new Date(salvo.em).getTime() > REENVIO_MS;
    if (salvo?.assinatura === assinatura && !velho) return;
    const t = window.setTimeout(() => void sincronizar(false), 3000);
    return () => window.clearTimeout(t);
  }, [assinatura, grupos.length, podeSincronizar, sincronizar]);

  return { ...estado, sincronizar: () => void sincronizar(true) };
}

function quando(iso: string | null) {
  if (!iso) return "ainda não enviada";
  const d = new Date(iso);
  return `atualizada ${d.toLocaleDateString("pt-BR")} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

/** Aba "Planilha" da Equipe: a planilha do Google aberta dentro do painel, com o estado da sincronia. */
export function PlanilhaEquipe({
  sincronia,
  podeSincronizar,
}: {
  sincronia: ReturnType<typeof useSincroniaPlanilha>;
  podeSincronizar: boolean;
}) {
  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-white/[0.06] px-4 py-3">
        <span className="hc-icone !size-8">
          <Sheet className="size-4" strokeWidth={1.7} />
        </span>
        <div className="min-w-0 leading-tight">
          <p className="text-[13px] font-semibold text-foreground">HOST — Equipe (Google Sheets)</p>
          <p className="text-[11.5px] text-muted-foreground">
            {!PLANILHA_EQUIPE.webApp
              ? "A planilha ainda não foi conectada."
              : sincronia.enviando
                ? "Enviando a lista para a planilha…"
                : sincronia.erro
                  ? `Última tentativa falhou: ${sincronia.erro}`
                  : `Igual ao painel · ${quando(sincronia.em)}`}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {podeSincronizar && (
            <button
              type="button"
              className="pilula"
              onClick={sincronia.sincronizar}
              disabled={sincronia.enviando || !PLANILHA_EQUIPE.webApp}
            >
              <RefreshCw className={sincronia.enviando ? "size-3.5 animate-spin" : "size-3.5"} />
              Sincronizar agora
            </button>
          )}
          <a className="pilula" href={urlPlanilhaEquipe} target="_blank" rel="noreferrer">
            <ExternalLink className="size-3.5" /> Abrir no Google Sheets
          </a>
        </div>
      </div>
      <iframe
        title="Planilha da Equipe"
        src={urlPlanilhaEquipeEmbutida}
        className="h-[72vh] w-full rounded-b-[18px] border-0 bg-[#0c0c0d]"
      />
      <p className="px-4 py-2.5 text-[11px] text-ink-3">
        A planilha se atualiza sozinha sempre que alguém de Coordinator para cima abre a Equipe e algo
        mudou. Para ver aqui dentro, a pessoa precisa ter acesso à planilha no Google.
      </p>
    </div>
  );
}
