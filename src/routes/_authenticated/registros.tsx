import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ClipboardCheck, Layers, Loader2, Plus, Search, Undo2, User, Users, X } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { isCoordinatorPlus, isManagerPlus, useMyRole } from "@/lib/permissions";
import { useRealtimeTable } from "@/lib/realtime";
import { getAuthUserData } from "@/lib/auth-cache";
import { cn } from "@/lib/utils";
import {
  TIPO_REGISTRO_LABEL,
  desfazerRegistros,
  fetchComandosPendentes,
  fetchMeuHostId,
  fetchRegistros,
  registrarAvulso,
  registrarComandos,
  resumoDoLote,
  type ComandoPendente,
  type Registro,
  type TipoRegistro,
} from "@/lib/registros";

export const Route = createFileRoute("/_authenticated/registros")({
  head: () => ({ meta: [{ title: "Registros — HOST" }] }),
  component: RegistrosPage,
});

const inputCls =
  "h-9 rounded-xl border border-input bg-black/25 px-3 text-[13px] text-foreground outline-none placeholder:text-muted-foreground focus:border-ring";

const quando = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "—";

type Filtro = "todos" | TipoRegistro;

function RegistrosPage() {
  const { data: role, isLoading } = useMyRole();
  if (isLoading) {
    return (
      <div className="pagina flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Carregando...
      </div>
    );
  }
  if (!isManagerPlus(role)) {
    return (
      <div className="pagina">
        <PageHeader kicker="CONTROLE ADMINISTRATIVO" title="Registros" subtitle="Só Manager, Coordinator, Director, CEO e Founder abrem esta tela." />
      </div>
    );
  }
  return <Registros podeDesfazerTodos={isCoordinatorPlus(role)} />;
}

function Registros({ podeDesfazerTodos }: { podeDesfazerTodos: boolean }) {
  const qc = useQueryClient();
  const [aba, setAba] = useState<"pendentes" | "feitos">("pendentes");
  const [meus, setMeus] = useState(true);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [busca, setBusca] = useState("");
  const [avulso, setAvulso] = useState<"voucher" | "manual" | null>(null);

  useRealtimeTable("staff_registros", [["registros-pendentes"], ["registros-feitos"]]);

  const { data: meuHostId = "" } = useQuery({ queryKey: ["meu-host-id"], queryFn: fetchMeuHostId, staleTime: 5 * 60_000 });
  const { data: meuUserId = "" } = useQuery({
    queryKey: ["meu-user-id"],
    queryFn: async () => (await getAuthUserData()).user?.id ?? "",
    staleTime: 5 * 60_000,
  });
  const pendentesQ = useQuery({ queryKey: ["registros-pendentes"], queryFn: fetchComandosPendentes, refetchInterval: 60_000 });
  const feitosQ = useQuery({ queryKey: ["registros-feitos"], queryFn: fetchRegistros });
  const pendentes = pendentesQ.data ?? [];
  const feitos = feitosQ.data ?? [];

  const atualizar = () => {
    void qc.invalidateQueries({ queryKey: ["registros-pendentes"] });
    void qc.invalidateQueries({ queryKey: ["registros-feitos"] });
  };

  const ehMeu = (responsavelId: string) => !!meuHostId && responsavelId === meuHostId;
  const termo = busca.trim().toLowerCase();
  const casa = (...campos: string[]) => !termo || campos.some((c) => c.toLowerCase().includes(termo));

  const pendentesVisiveis = pendentes.filter(
    (c) =>
      (!meus || ehMeu(c.responsavelId)) &&
      (filtro === "todos" || c.tipo === filtro) &&
      casa(c.responsavelNome, c.usuario, c.detalhe),
  );
  const meusPendentes = pendentes.filter((c) => ehMeu(c.responsavelId)).length;

  const feitosVisiveis = feitos.filter(
    (r) =>
      (!meus || ehMeu(r.responsavelId) || r.registradoPor === meuUserId) &&
      (filtro === "todos" || r.tipo === filtro) &&
      casa(r.responsavelNome, r.usuario, r.detalhe, r.motivo, r.orgSet, r.registradoPorNome),
  );

  return (
    <div className="pagina">
      <PageHeader
        kicker="CONTROLE ADMINISTRATIVO"
        title="Registros"
        subtitle="Todo comando dado pela staff precisa de um motivo. Registre e clique em Concluir."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setAvulso("voucher")}>
              <Plus className="size-4" /> Voucher do site
            </Button>
            <Button onClick={() => setAvulso("manual")}>
              <Plus className="size-4" /> Registro manual
            </Button>
          </div>
        }
      />

      {/* no topo: só os meus ou de todos */}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="segmentos" role="group" aria-label="De quem">
          <button type="button" aria-pressed={meus} onClick={() => setMeus(true)}>
            <User className="size-3.5" /> Meus registros
            {meusPendentes > 0 && <span className="menu-tag-novo ml-1">{meusPendentes}</span>}
          </button>
          <button type="button" aria-pressed={!meus} onClick={() => setMeus(false)}>
            <Users className="size-3.5" /> Todos da staff
          </button>
        </div>
        <div className="segmentos" role="group" aria-label="Aba">
          <button type="button" aria-pressed={aba === "pendentes"} onClick={() => setAba("pendentes")}>
            <ClipboardCheck className="size-3.5" /> Para registrar
            <span className="tabular-nums text-muted-foreground">{pendentesVisiveis.length}</span>
          </button>
          <button type="button" aria-pressed={aba === "feitos"} onClick={() => setAba("feitos")}>
            <Check className="size-3.5" /> Registros realizados
          </button>
        </div>
        <div className="segmentos" role="group" aria-label="Tipo">
          {(["todos", "vip", "addcar", "voucher", "manual"] as Filtro[]).map((t) => (
            <button key={t} type="button" aria-pressed={filtro === t} onClick={() => setFiltro(t)}>
              {t === "todos" ? "Todos" : TIPO_REGISTRO_LABEL[t]}
            </button>
          ))}
        </div>
        <label className="relative ml-auto">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar nome, item, motivo..." className={cn(inputCls, "w-64 pl-8")} />
        </label>
      </div>

      {meus && !meuHostId && (
        <p className="mt-4 rounded-xl border border-dashed border-white/[0.12] px-4 py-3 text-[12.5px] text-muted-foreground">
          Seu ID HOST não está no seu cadastro da Equipe, então o site não sabe quais comandos são seus. Peça para
          preencherem em Equipe → Editar IDs, ou veja “Todos da staff”.
        </p>
      )}

      {aba === "pendentes" ? (
        <Pendentes
          carregando={pendentesQ.isLoading}
          erro={pendentesQ.error}
          comandos={pendentesVisiveis}
          aoRegistrar={atualizar}
        />
      ) : (
        <Feitos
          carregando={feitosQ.isLoading}
          registros={feitosVisiveis}
          podeDesfazer={(r) => podeDesfazerTodos || r.registradoPor === meuUserId}
          aoDesfazer={atualizar}
        />
      )}

      {avulso && <RegistroAvulso tipo={avulso} onClose={() => setAvulso(null)} onFeito={atualizar} />}
    </div>
  );
}

function Pendentes({
  carregando,
  erro,
  comandos,
  aoRegistrar,
}: {
  carregando: boolean;
  erro: unknown;
  comandos: ComandoPendente[];
  aoRegistrar: () => void;
}) {
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [motivos, setMotivos] = useState<Record<number, string>>({});
  const [loteMotivo, setLoteMotivo] = useState("");
  const [loteSet, setLoteSet] = useState("");

  const registrar = useMutation({
    mutationFn: ({ lista, motivo, set }: { lista: ComandoPendente[]; motivo: string; set: string }) =>
      registrarComandos(lista, motivo, set),
    onSuccess: (_d, v) => {
      toast.success(v.lista.length > 1 ? `${v.lista.length} comandos registrados.` : "Registro concluído.");
      setMarcados((m) => {
        const n = new Set(m);
        v.lista.forEach((c) => n.delete(c.logId));
        return n;
      });
      if (v.lista.length > 1) {
        setLoteMotivo("");
        setLoteSet("");
      }
      aoRegistrar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível registrar."),
  });

  const visiveisMarcados = comandos.filter((c) => marcados.has(c.logId));
  const todosMarcados = comandos.length > 0 && visiveisMarcados.length === comandos.length;
  const alternar = (id: number) =>
    setMarcados((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  if (carregando) {
    return (
      <div className="mt-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Carregando comandos...
      </div>
    );
  }
  if (erro) {
    return <p className="mt-6 text-sm text-destructive">Não foi possível carregar os comandos das logs.</p>;
  }
  if (!comandos.length) {
    return (
      <p className="mt-6 rounded-[14px] border border-dashed border-white/[0.1] py-10 text-center text-sm text-muted-foreground">
        Nada para registrar aqui.
      </p>
    );
  }

  return (
    <div className="mt-5">
      {/* registrar em massa: aparece ao marcar comandos */}
      <div
        className={cn(
          "glass sticky top-3 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-[18px] p-3 transition-opacity",
          visiveisMarcados.length ? "opacity-100" : "pointer-events-none hidden",
        )}
      >
        <Layers className="size-4 text-muted-foreground" />
        <span className="text-[13px] font-semibold">
          {visiveisMarcados.length} selecionado{visiveisMarcados.length > 1 ? "s" : ""}
        </span>
        <span className="text-[12px] text-muted-foreground">{resumoDoLote(visiveisMarcados)}</span>
        <input
          value={loteMotivo}
          onChange={(e) => setLoteMotivo(e.target.value)}
          placeholder="Motivo de todos (ex.: ENTREGA DE ORGANIZAÇÃO)"
          className={cn(inputCls, "min-w-64 flex-1")}
        />
        <input value={loteSet} onChange={(e) => setLoteSet(e.target.value)} placeholder="Set (ex.: Muni01)" className={cn(inputCls, "w-40")} />
        <Button
          disabled={!loteMotivo.trim() || registrar.isPending}
          onClick={() => registrar.mutate({ lista: visiveisMarcados, motivo: loteMotivo, set: loteSet })}
        >
          {registrar.isPending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Concluir todos
        </Button>
        <Button variant="ghost" size="icon" aria-label="Limpar seleção" onClick={() => setMarcados(new Set())}>
          <X className="size-4" />
        </Button>
      </div>

      <div className="glass overflow-hidden rounded-[18px]">
        <div className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-2.5 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
          <input
            type="checkbox"
            aria-label="Marcar todos"
            checked={todosMarcados}
            onChange={() => setMarcados(todosMarcados ? new Set() : new Set(comandos.map((c) => c.logId)))}
            className="size-4 accent-[#ce0e0e]"
          />
          <span>Marque vários para registrar juntos</span>
        </div>
        <ul className="divide-y divide-white/[0.05]">
          {comandos.map((c) => {
            const motivo = motivos[c.logId] ?? "";
            return (
              <li key={c.logId} className={cn("flex flex-wrap items-center gap-3 px-4 py-3", marcados.has(c.logId) && "bg-white/[0.03]")}>
                <input
                  type="checkbox"
                  aria-label="Marcar comando"
                  checked={marcados.has(c.logId)}
                  onChange={() => alternar(c.logId)}
                  className="size-4 accent-[#ce0e0e]"
                />
                <span className="hc-selo w-[84px] justify-center">{TIPO_REGISTRO_LABEL[c.tipo]}</span>
                <div className="min-w-0 flex-1 basis-64">
                  <p className="truncate text-[13px] font-semibold text-foreground">
                    {c.detalhe || "—"} <span className="font-normal text-muted-foreground">para</span> {c.usuario || "—"}
                  </p>
                  <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground" title={c.mensagem}>
                    {c.responsavelId ? `#${c.responsavelId} - ` : ""}
                    {c.responsavelNome || "Sem responsável na log"} · {quando(c.em)}
                  </p>
                </div>
                <input
                  value={motivo}
                  onChange={(e) => setMotivos((m) => ({ ...m, [c.logId]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && motivo.trim()) registrar.mutate({ lista: [c], motivo, set: "" });
                  }}
                  placeholder="Descreva o motivo"
                  className={cn(inputCls, "w-72")}
                />
                <Button
                  variant="outline"
                  disabled={!motivo.trim() || registrar.isPending}
                  onClick={() => registrar.mutate({ lista: [c], motivo, set: "" })}
                >
                  <Check className="size-4" /> Concluir
                </Button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function Feitos({
  carregando,
  registros,
  podeDesfazer,
  aoDesfazer,
}: {
  carregando: boolean;
  registros: Registro[];
  podeDesfazer: (r: Registro) => boolean;
  aoDesfazer: () => void;
}) {
  const [aberto, setAberto] = useState<string | null>(null);
  const desfazer = useMutation({
    mutationFn: (ids: string[]) => desfazerRegistros(ids),
    onSuccess: () => {
      toast.success("Registro desfeito: o comando voltou para “Para registrar”.");
      aoDesfazer();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível desfazer."),
  });

  // registros feitos juntos aparecem num cartão só
  const grupos = useMemo(() => {
    const mapa = new Map<string, Registro[]>();
    for (const r of registros) {
      const chave = r.lote ?? r.id;
      mapa.set(chave, [...(mapa.get(chave) ?? []), r]);
    }
    return [...mapa.entries()];
  }, [registros]);

  if (carregando) {
    return (
      <div className="mt-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Carregando registros...
      </div>
    );
  }
  if (!grupos.length) {
    return (
      <p className="mt-6 rounded-[14px] border border-dashed border-white/[0.1] py-10 text-center text-sm text-muted-foreground">
        Nenhum registro ainda.
      </p>
    );
  }

  return (
    <ul className="mt-5 space-y-2">
      {grupos.map(([chave, regs]) => {
        const r = regs[0]!;
        const lote = regs.length > 1;
        const pode = regs.every(podeDesfazer);
        return (
          <li key={chave} className="hc-dentro p-3.5">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[14px] font-semibold text-foreground">{r.motivo}</span>
                  {r.orgSet && <span className="hc-selo">Set {r.orgSet}</span>}
                  <span className="hc-selo">{lote ? resumoDoLote(regs) : TIPO_REGISTRO_LABEL[r.tipo]}</span>
                </div>
                {!lote && (
                  <p className="mt-1 text-[12.5px] text-muted-foreground">
                    {r.detalhe || "—"} para {r.usuario || "—"} · deu: {r.responsavelId ? `#${r.responsavelId} - ` : ""}
                    {r.responsavelNome || "—"}
                    {r.logEm ? ` · ${quando(r.logEm)}` : ""}
                  </p>
                )}
                <p className="mt-1 text-[11.5px] text-muted-foreground">
                  Registrado por {r.registradoPorNome || "—"} em {quando(r.registradoEm)}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {lote && (
                  <Button variant="ghost" size="sm" onClick={() => setAberto(aberto === chave ? null : chave)}>
                    {aberto === chave ? "Esconder" : `Ver os ${regs.length}`}
                  </Button>
                )}
                {pode && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={desfazer.isPending}
                    onClick={() => {
                      if (window.confirm(lote ? `Desfazer os ${regs.length} registros deste lote?` : "Desfazer este registro?"))
                        desfazer.mutate(regs.map((x) => x.id));
                    }}
                  >
                    <Undo2 className="size-3.5" /> Desfazer
                  </Button>
                )}
              </div>
            </div>
            {lote && aberto === chave && (
              <ul className="mt-3 space-y-1 border-t border-white/[0.06] pt-3 text-[12.5px]">
                {regs.map((x) => (
                  <li key={x.id} className="flex flex-wrap gap-x-2 text-muted-foreground">
                    <span className="text-foreground">{TIPO_REGISTRO_LABEL[x.tipo]}</span>
                    <span>{x.detalhe || "—"}</span>
                    <span>para {x.usuario || "—"}</span>
                    <span>· deu: {x.responsavelNome || "—"}</span>
                    {x.logEm && <span>· {quando(x.logEm)}</span>}
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function RegistroAvulso({
  tipo,
  onClose,
  onFeito,
}: {
  tipo: "voucher" | "manual";
  onClose: () => void;
  onFeito: () => void;
}) {
  const [usuario, setUsuario] = useState("");
  const [detalhe, setDetalhe] = useState("");
  const [motivo, setMotivo] = useState("");
  const [orgSet, setOrgSet] = useState("");
  const salvar = useMutation({
    mutationFn: () => registrarAvulso({ tipo, usuario, detalhe, motivo, orgSet }),
    onSuccess: () => {
      toast.success("Registro concluído.");
      onFeito();
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível registrar."),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tipo === "voucher" ? "Voucher do site" : "Registro manual"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <label className="grid gap-1 text-[12px] text-muted-foreground">
            Para quem (passaporte e nome)
            <input value={usuario} onChange={(e) => setUsuario(e.target.value)} placeholder="ex.: #879 - Silva Kodiak" className={inputCls} />
          </label>
          <label className="grid gap-1 text-[12px] text-muted-foreground">
            {tipo === "voucher" ? "Voucher gerado" : "O que foi feito"}
            <input
              value={detalhe}
              onChange={(e) => setDetalhe(e.target.value)}
              placeholder={tipo === "voucher" ? "ex.: código ou produto do voucher" : "ex.: devolução de item"}
              className={inputCls}
            />
          </label>
          <label className="grid gap-1 text-[12px] text-muted-foreground">
            Motivo
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="ex.: ENTREGA DE ORGANIZAÇÃO" className={inputCls} />
          </label>
          <label className="grid gap-1 text-[12px] text-muted-foreground">
            Set (opcional)
            <input value={orgSet} onChange={(e) => setOrgSet(e.target.value)} placeholder="ex.: Muni01" className={inputCls} />
          </label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!motivo.trim() || salvar.isPending} onClick={() => salvar.mutate()}>
            {salvar.isPending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Concluir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
