import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ListChecks, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useRealtimeTable } from "@/lib/realtime";
import { cn } from "@/lib/utils";
import {
  addItemChecklistUpdate,
  fetchChecklistUpdate,
  marcarItemChecklistUpdate,
  removerItemChecklistUpdate,
  type ItemChecklistUpdate,
} from "@/lib/update-config";

/** Checklist da lateral da tela UPDATE: o que falta para esta versão sair. */
export function ChecklistLateral() {
  const qc = useQueryClient();
  const [texto, setTexto] = useState("");
  useRealtimeTable("update_checklist", [["update-checklist"]]);
  const { data: itens = [], isLoading } = useQuery({ queryKey: ["update-checklist"], queryFn: fetchChecklistUpdate });
  const recarregar = () => void qc.invalidateQueries({ queryKey: ["update-checklist"] });

  const adicionar = useMutation({
    mutationFn: (t: string) => addItemChecklistUpdate(t),
    onSuccess: () => {
      setTexto("");
      recarregar();
    },
    onError: () => toast.error("Não foi possível adicionar."),
  });
  const marcar = useMutation({
    mutationFn: ({ id, feito }: { id: string; feito: boolean }) => marcarItemChecklistUpdate(id, feito),
    onMutate: ({ id, feito }) =>
      qc.setQueryData<ItemChecklistUpdate[]>(["update-checklist"], (old) => old?.map((i) => (i.id === id ? { ...i, feito } : i))),
    onSettled: recarregar,
  });
  const remover = useMutation({
    mutationFn: (id: string) => removerItemChecklistUpdate(id),
    onSuccess: recarregar,
    onError: () => toast.error("Não foi possível remover."),
  });

  const feitos = itens.filter((i) => i.feito).length;
  const enviar = () => {
    const t = texto.trim();
    if (t && !adicionar.isPending) adicionar.mutate(t);
  };

  return (
    <aside className="glass rounded-[22px] p-4 xl:sticky xl:top-6 xl:self-start">
      <div className="flex items-center gap-2">
        <ListChecks className="size-4 text-muted-foreground" />
        <h2 className="font-display text-[14px] font-semibold text-foreground">Checklist</h2>
        <span className="hc-selo ml-auto tabular-nums">
          {feitos}/{itens.length}
        </span>
      </div>
      <div className="mt-3 flex gap-2">
        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && enviar()}
          placeholder="Novo item"
          className="h-9 min-w-0 flex-1 rounded-xl border border-input bg-black/25 px-3 text-[13px] text-foreground outline-none placeholder:text-muted-foreground focus:border-ring"
        />
        <button
          type="button"
          onClick={enviar}
          disabled={!texto.trim() || adicionar.isPending}
          aria-label="Adicionar item"
          className="grid size-9 place-items-center rounded-xl bg-white/[0.06] text-foreground hover:bg-white/[0.12] disabled:opacity-40"
        >
          {adicionar.isPending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
        </button>
      </div>
      {isLoading ? (
        <p className="mt-4 text-[12px] text-muted-foreground">Carregando...</p>
      ) : itens.length === 0 ? (
        <p className="mt-4 text-[12px] text-muted-foreground">Nenhum item ainda.</p>
      ) : (
        <ul className="mt-3 space-y-1">
          {itens.map((i) => (
            <li key={i.id} className="group flex items-start gap-2 rounded-lg px-1.5 py-1.5 hover:bg-white/[0.03]">
              <input
                type="checkbox"
                checked={i.feito}
                onChange={() => marcar.mutate({ id: i.id, feito: !i.feito })}
                aria-label={i.texto}
                className="mt-0.5 size-4 shrink-0 accent-[#ce0e0e]"
              />
              <span className={cn("min-w-0 flex-1 text-[13px] leading-snug", i.feito && "text-muted-foreground line-through")}>
                {i.texto}
              </span>
              <button
                type="button"
                onClick={() => remover.mutate(i.id)}
                aria-label={`Remover ${i.texto}`}
                className="text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100 focus:opacity-100"
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
