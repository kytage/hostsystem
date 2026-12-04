import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  UserPlus,
  KeyRound,
  Trash2,
  ShieldCheck,
  Lock,
  Copy,
  MapPin,
  X,
  Search,
  IdCard,
  Check,
  Pencil,
  ChevronRight,
  Users,
  Crown,
  BarChart3,
  AlertTriangle,
  Clapperboard,
  Plus,
  AtSign,
  ArrowUpCircle,
  Network,
  Table2,
  Archive,
  Sheet,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { MinimalSelect } from "@/components/ui/minimal-select";
import { DEFAULT_AVATAR_URL } from "@/lib/avatar";
import {
  ROLE_LABELS,
  ROLE_ORDER,
  ROLE_DOT,
  useMyRole,
  useCan,
  useAreas,
  AREAS,
  AREA_LABELS,
  AREA_EMOJIS,
  isCoordinatorPlus,
  type AppRole,
} from "@/lib/permissions";
import {
  listUsers,
  createUser,
  deleteUser,
  resetUserPassword,
  updateUserRole,
  setUserAreas,
  setUserIdentifiers,
  renameUser,
} from "@/lib/users.functions";
import {
  listCasting,
  createCasting,
  updateCasting,
  deleteCasting,
  type CastingRow,
  type CastingInput,
} from "@/lib/casting";
import type { EquipeUser } from "@/lib/equipe-merge";
import { PageHeader } from "@/components/page-header";
import { Indice, Indices } from "@/components/indice";
import { PermissoesModal } from "@/components/permissoes-modal";
import { PuxarCommit } from "@/components/puxar-commit";
import { UsuariosArquivados } from "@/components/equipe/usuarios-arquivados";
import { PlanilhaEquipe, useSincroniaPlanilha } from "@/components/equipe/planilha-equipe";
import { urlPlanilhaEquipe } from "@/lib/equipe-planilha";
import { useMenu } from "@/components/app-sidebar";
import { BotaoReiniciarSite } from "@/components/reiniciar-site";
import { TeamOrgChart, PersonDrawer } from "@/components/equipe/team-org-chart";
import {
  BotaoAnotacoes,
  podeAnotar,
  useStaffAnotacoes,
} from "@/components/equipe/staff-anotacoes";

export const Route = createFileRoute("/_authenticated/usuarios")({
  head: () => ({
    meta: [
      { title: "Equipe | HOST Admin" },
      {
        name: "description",
        content: "Painel único da equipe HOST: usuários, cargos, áreas e casting.",
      },
      { property: "og:title", content: "Equipe | HOST Admin" },
      {
        property: "og:description",
        content: "Gestão de usuários, cargos, áreas e casting do servidor HOST.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EquipePage,
});

type UserRow = EquipeUser;
type Aba = "equipe" | "casting" | "arquivados" | "planilha";

const ABAS: { key: Aba; label: string; icon: typeof Users }[] = [
  { key: "equipe", label: "Equipe", icon: Users },
  { key: "casting", label: "Casting", icon: Clapperboard },
  { key: "arquivados", label: "Arquivados", icon: Archive },
  { key: "planilha", label: "Planilha", icon: Sheet },
];

/** Confirma a exclusão e pede um motivo (opcional). null = cancelou. */
function pedirMotivoExclusao(username: string): string | null {
  const motivo = prompt(
    `Excluir o usuário "${username}"?

O acesso dele ao painel é removido e tudo dele (anotações, tarefas, punições, cargo e áreas) vai para a aba ARQUIVADOS.

Motivo (opcional):`,
    "",
  );
  return motivo === null ? null : motivo.trim();
}

const ONLINE_WINDOW_MS = 5 * 60 * 1000;
const EMPTY_CASTING: CastingInput = { nome: "", host_id: "", discord_id: "", obs: "" };

/** Converte um nome de casting em username válido (minúsculo, sem acentos/símbolos). */
function slugUsername(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "");
}

function isOnline(value: string | null) {
  return !!value && Date.now() - new Date(value).getTime() < ONLINE_WINDOW_MS;
}

/** Formata o último acesso de forma relativa (ex.: "há 3 h", "há 5 d") */
function formatUltimoLogin(value: string | null): string {
  if (!value) return "";
  const diff = Date.now() - new Date(value).getTime();
  if (Number.isNaN(diff)) return "";
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "agora mesmo";
  if (min < 60) return `há ${min} min`;
  const horas = Math.floor(min / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  if (dias < 30) return `há ${dias} d`;
  return new Date(value).toLocaleDateString("pt-BR");
}

function UltimoLogin({ value }: { value: string | null }) {
  if (!value) {
    return (
      <span
        title="Nunca logou"
        className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-destructive/40 bg-destructive/15 text-xs font-semibold text-destructive"
      >
        X
      </span>
    );
  }
  return (
    <span
      title={new Date(value).toLocaleString("pt-BR")}
      className="text-xs font-medium text-muted-foreground"
    >
      {formatUltimoLogin(value)}
    </span>
  );
}

function CopyValue({ value }: { value: string }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex items-center gap-1.5 font-mono text-xs text-foreground">
      <span className="truncate">{value}</span>
      <button
        type="button"
        title="Copiar"
        onClick={() => {
          void navigator.clipboard
            .writeText(value)
            .then(() => toast.success("Copiado!"))
            .catch(() => toast.error("Não foi possível copiar"));
        }}
        className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
      >
        <Copy className="size-3" />
      </button>
    </span>
  );
}


/** Cor de cada cargo (faixa do grupo e traço da linha), no estilo da planilha do Ilegal. */
const ROLE_HEX: Record<AppRole, string> = {
  founder: "#e5231b",
  c_level: "#f5b301",
  direcao: "#fb923c",
  coordinator: "#f43f5e",
  manager: "#a855f7",
  head_moderator: "#3b82f6",
  staff: "#22c55e",
  support: "#14b8a6",
  contributor: "#94a3b8",
  dev: "#64748b",
};

const celulaEq = "px-3 py-[7px] align-middle";

/**
 * Tabela da Equipe no estilo da planilha do Ilegal: agrupada por cargo (faixa colorida), uma linha
 * por pessoa (sem numeração: o total fica só no topo, ao lado de "Nome"), o ID HOST em destaque e
 * as ações acendendo ao passar o mouse.
 */
function TabelaEquipe({
  usuarios,
  anota,
  anotacoes,
  isFounder,
  podeEditar,
  podeExcluir,
  onCargo,
  onRenomear,
  onIds,
  onAreas,
  onToken,
  onExcluir,
  areaLabel,
}: {
  usuarios: UserRow[];
  anota: boolean;
  anotacoes: Parameters<typeof BotaoAnotacoes>[0]["anotacoes"];
  isFounder: boolean;
  podeEditar: boolean;
  podeExcluir: boolean;
  onCargo: (u: UserRow, role: AppRole) => void;
  onRenomear: (u: UserRow) => void;
  onIds: (u: UserRow) => void;
  onAreas: (u: UserRow) => void;
  onToken: (u: UserRow) => void;
  onExcluir: (u: UserRow) => void;
  areaLabel: (a: string) => string;
}) {
  const grupos = ROLE_ORDER.map((role) => ({ role, lista: usuarios.filter((u) => u.role === role) })).filter(
    (g) => g.lista.length > 0,
  );
  const colunas = ["ID Host", "Nome", "Cargo", "ID Discord", "Áreas", "Último login", ""];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1100px] border-collapse text-left text-[12px] leading-tight">
        <thead>
          <tr className="border-b border-white/[0.06]">
            {colunas.map((c, n) => (
              <th
                key={c || "acoes"}
                className={cn(
                  celulaEq,
                  "py-[8px] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-3",
                  n === 0 && "w-[104px] pl-4",
                  n === 2 && "w-[170px]",
                  n === 3 && "w-[190px]",
                  n === 5 && "w-[110px]",
                  n === 6 && "w-[150px]",
                )}
              >
                {c}
                {c === "Nome" && (
                  <span className="ml-1.5 normal-case tracking-normal text-ink-3">
                    · <b className="font-semibold text-foreground">{usuarios.length}</b>
                  </span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        {grupos.length === 0 && (
          <tbody>
            <tr>
              <td colSpan={colunas.length} className="px-4 py-10 text-center text-muted-foreground">
                Nenhum registro encontrado.
              </td>
            </tr>
          </tbody>
        )}
        {grupos.map(({ role, lista }) => {
          const cor = ROLE_HEX[role];
          const online = lista.filter((u) => isOnline(u.last_sign_in_at)).length;
          return (
            <tbody key={role}>
              {/* faixa do cargo: a cor vem do canto e some para a direita */}
              <tr className="border-b border-white/[0.06]">
                <td
                  colSpan={colunas.length}
                  className="px-4 py-[6px]"
                  style={{ background: `linear-gradient(90deg, ${cor}30, ${cor}0d 26%, transparent 58%)` }}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="size-[7px] rounded-full" style={{ background: cor, boxShadow: `0 0 10px ${cor}` }} />
                    <span className="text-[12.5px] font-semibold text-foreground">{ROLE_LABELS[role]}</span>
                    <span className="font-display text-[12px] font-medium tabular-nums" style={{ color: cor }}>
                      {lista.length}
                    </span>
                    {online > 0 && (
                      <span className="flex items-center gap-1 text-[10.5px] text-emerald-300/90">
                        <i className="size-1.5 rounded-full bg-emerald-400" /> {online} online
                      </span>
                    )}
                  </div>
                </td>
              </tr>
              {lista.map((u) => {
                const on = isOnline(u.last_sign_in_at);
                const areasVisiveis = u.areas.slice(0, 3);
                const resto = u.areas.slice(3);
                return (
                  <tr key={u.id} className="group border-b border-white/[0.06] transition-colors hover:bg-white/[0.03]">
                    <td className={cn(celulaEq, "pl-4")} style={{ boxShadow: `inset 2px 0 0 ${cor}` }}>
                      <span className="flex items-center gap-1.5">
                        {/* ID HOST em destaque: uma etiqueta clara, em número grande */}
                        {u.host_id ? (
                          <span className="equipe-id-host" title={`ID HOST ${u.host_id}`}>
                            {u.host_id}
                          </span>
                        ) : (
                          <span className="equipe-id-host equipe-id-host-vazio" title="Sem ID HOST">
                            —
                          </span>
                        )}
                        {anota && (
                          <BotaoAnotacoes staffId={u.id} staffNome={u.username} anotacoes={anotacoes} souFounder={isFounder} />
                        )}
                      </span>
                    </td>
                    <td className={celulaEq}>
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="relative shrink-0">
                          <img
                            src={u.avatar_url || DEFAULT_AVATAR_URL}
                            alt=""
                            className="size-6 rounded-md border border-white/[0.08] bg-muted object-cover"
                          />
                          <span
                            title={on ? "Online agora" : "Offline"}
                            className={cn(
                              "absolute -bottom-0.5 -right-0.5 size-2 rounded-full border-[1.5px] border-card",
                              on ? "bg-emerald-500" : "bg-muted-foreground/40",
                            )}
                          />
                        </span>
                        <span className="truncate font-semibold text-foreground" title={`@${u.username}`}>
                          {u.username}
                        </span>
                      </span>
                    </td>
                    <td className={celulaEq}>
                      {podeEditar && u.role !== "founder" ? (
                        <MinimalSelect
                          value={u.role}
                          onChange={(v) => onCargo(u, v as AppRole)}
                          className="h-7 w-full rounded-lg px-2.5 text-[11.5px] font-semibold"
                          options={ROLE_ORDER.filter((x) => isFounder || x !== "founder").map((x) => ({
                            value: x,
                            label: ROLE_LABELS[x],
                          }))}
                        />
                      ) : (
                        <span className="flex items-center gap-1.5 text-[11.5px] font-semibold">
                          <span className="size-[7px] rounded-full" style={{ background: cor }} />
                          {ROLE_LABELS[u.role]}
                        </span>
                      )}
                    </td>
                    <td className={cn(celulaEq, "[&_span]:text-[11px]")}>
                      <CopyValue value={u.discord_id} />
                    </td>
                    <td className={celulaEq}>
                      {u.areas.length === 0 ? (
                        <span className="text-foreground/25">—</span>
                      ) : (
                        <span className="flex flex-wrap items-center gap-1">
                          {areasVisiveis.map((a) => {
                            const lider = (u.areaNiveis ?? {})[a] === "lider";
                            return (
                              <span
                                key={a}
                                title={lider ? "Líder da área" : "Auxiliar da área"}
                                className={cn(
                                  "flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-[2px] text-[10.5px] font-semibold",
                                  lider ? "bg-amber-300/[0.09] text-foreground" : "bg-white/[0.04] text-muted-foreground",
                                )}
                              >
                                {lider ? <Crown className="size-2.5 text-amber-300" /> : null}
                                {areaLabel(a)}
                              </span>
                            );
                          })}
                          {resto.length > 0 && (
                            <span
                              title={resto.map(areaLabel).join(", ")}
                              className="cursor-help rounded-md bg-white/[0.04] px-1.5 py-[2px] text-[10.5px] font-semibold text-ink-3"
                            >
                              +{resto.length}
                            </span>
                          )}
                        </span>
                      )}
                    </td>
                    <td className={celulaEq}>
                      <UltimoLogin value={u.last_sign_in_at} />
                    </td>
                    <td className={celulaEq}>
                      {/* ações discretas: acendem ao passar o mouse na linha */}
                      <span className="flex items-center justify-end gap-1 opacity-45 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        {podeEditar && (
                          <>
                            <button onClick={() => onRenomear(u)} title="Renomear usuário" className="hc-seta !size-6">
                              <AtSign className="size-3" />
                            </button>
                            <button onClick={() => onIds(u)} title="Editar IDs" className="hc-seta !size-6">
                              <Pencil className="size-3" />
                            </button>
                            <button onClick={() => onAreas(u)} title="Editar áreas" className="hc-seta !size-6">
                              <MapPin className="size-3" />
                            </button>
                            <button onClick={() => onToken(u)} title="Gerar token de acesso" className="hc-seta !size-6">
                              <KeyRound className="size-3" />
                            </button>
                          </>
                        )}
                        {podeExcluir && u.role !== "founder" && (
                          <button
                            onClick={() => onExcluir(u)}
                            title="Excluir usuário"
                            className="hc-seta !size-6 hover:!border-destructive/40 hover:!bg-destructive/10 hover:!text-destructive"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

function EquipePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: myRole, isLoading: loadingRole } = useMyRole();
  const { data: areasList } = useAreas();
  const can = useCan();

  const legacyManager = myRole === "founder" || myRole === "c_level";
  const podeVer = legacyManager || can("usuarios", "view") || can("controle_staff", "view");
  const podeCriar = legacyManager || can("usuarios", "create");
  const podeEditar = legacyManager || can("usuarios", "edit");
  const podeExcluir = legacyManager || can("usuarios", "delete");
  const isFounder = myRole === "founder";
  // anotações sobre cada staff (Coordinator+)
  const anota = podeAnotar(myRole);
  const { data: anotacoes = [] } = useStaffAnotacoes(anota);

  const { data: users, isLoading: loadingUsers } = useQuery({
    queryKey: ["users-list"],
    queryFn: () => listUsers(),
    enabled: podeVer,
  });

  const { data: casting, isLoading: loadingCasting } = useQuery({
    queryKey: ["casting-list"],
    queryFn: () => listCasting(),
    enabled: podeVer,
  });

  const [aba, setAba] = useState<Aba>("equipe");
  const [visao, setVisao] = useState<"org" | "tabela">("org");
  const [selecionado, setSelecionado] = useState<UserRow | null>(null);
  useEffect(() => {
    try {
      const v = localStorage.getItem("host-equipe-visao");
      if (v === "org" || v === "tabela") setVisao(v);
    } catch {
      // sem armazenamento: fica na visão padrão
    }
  }, []);
  const trocarVisao = (v: "org" | "tabela") => {
    setVisao(v);
    try {
      localStorage.setItem("host-equipe-visao", v);
    } catch {
      // sem armazenamento: só não lembra da escolha
    }
  };
  const [busca, setBusca] = useState("");
  const [areaFiltro, setAreaFiltro] = useState<string>("todas");
  const [cargoFiltro, setCargoFiltro] = useState<string>("todos");

  const [novoOpen, setNovoOpen] = useState(false);
  const [novoUser, setNovoUser] = useState("");
  const [novoRole, setNovoRole] = useState<AppRole>("staff");
  const [tokenGerado, setTokenGerado] = useState<{ username: string; token: string } | null>(null);

  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);
  const [areaTarget, setAreaTarget] = useState<UserRow | null>(null);
  const [selectedAreas, setSelectedAreas] = useState<string[]>([]);
  /** Áreas em que o usuário é LÍDER (subconjunto de selectedAreas) */
  const [selectedLideres, setSelectedLideres] = useState<string[]>([]);
  const [idsTarget, setIdsTarget] = useState<UserRow | null>(null);
  const [discordId, setDiscordId] = useState("");
  const [hostId, setHostId] = useState("");
  const [renameTarget, setRenameTarget] = useState<UserRow | null>(null);
  const [novoNome, setNovoNome] = useState("");
  const [permOpen, setPermOpen] = useState(false);
  /** Pessoa já escolhida ao abrir a Central pela ficha do usuário. */
  const [permPessoa, setPermPessoa] = useState<string | null>(null);

  /** null = fechado, { id: null } = novo registro */
  const [castingForm, setCastingForm] = useState<({ id: string | null } & CastingInput) | null>(
    null,
  );

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["users-list"] });
    void queryClient.invalidateQueries({ queryKey: ["role-permissions"] });
    void queryClient.invalidateQueries({ queryKey: ["area-permissions"] });
  };
  const invalidateCasting = () => {
    void queryClient.invalidateQueries({ queryKey: ["casting-list"] });
  };

  const copiarToken = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Token copiado");
    } catch {
      toast.error("Não foi possível copiar");
    }
  };

  const mutCreate = useMutation({
    mutationFn: async () => {
      const username = novoUser.trim().toLowerCase();
      const res = await createUser({ data: { username, role: novoRole } });
      return { ...res, username };
    },
    onSuccess: (res) => {
      toast.success("Usuário criado com sucesso");
      setNovoOpen(false);
      setTokenGerado({ username: res.username, token: res.token });
      setNovoUser("");
      setNovoRole("staff");
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const mutDelete = useMutation({
    mutationFn: (v: { userId: string; motivo: string }) => deleteUser({ data: v }),
    onSuccess: () => {
      toast.success("Usuário excluído — os dados dele foram para ARQUIVADOS");
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ["usuarios-arquivados"] });
    },
    onError: (e) => toast.error(e.message),
  });

  const mutReset = useMutation({
    mutationFn: () => {
      if (!resetTarget) throw new Error("Selecione um usuário para gerar o token");
      return resetUserPassword({ data: { userId: resetTarget.id } });
    },
    onSuccess: (res) => {
      toast.success("Token de acesso gerado");
      setTokenGerado({ username: resetTarget!.username, token: res.token });
      setResetTarget(null);
    },
    onError: (e) => toast.error(e.message),
  });

  const mutRename = useMutation({
    mutationFn: () => {
      if (!renameTarget) throw new Error("Selecione um usuário");
      return renameUser({
        data: { userId: renameTarget.id, username: novoNome.trim().toLowerCase() },
      });
    },
    onSuccess: () => {
      toast.success("Nome atualizado");
      setRenameTarget(null);
      setNovoNome("");
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const mutRole = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: AppRole }) =>
      updateUserRole({ data: { userId, role } }),
    onSuccess: () => {
      toast.success("Cargo atualizado");
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const mutArea = useMutation({
    mutationFn: ({
      userId,
      areas,
      lideres,
    }: {
      userId: string;
      areas: string[];
      lideres: string[];
    }) => setUserAreas({ data: { userId, areas, lideres } }),
    onSuccess: () => {
      toast.success("Áreas atualizadas");
      setAreaTarget(null);
      setSelectedAreas([]);
      setSelectedLideres([]);
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const mutIds = useMutation({
    mutationFn: ({ userId }: { userId: string }) =>
      setUserIdentifiers({
        data: { userId, discord_id: discordId.trim(), host_id: hostId.trim() },
      }),
    onSuccess: () => {
      toast.success("Identificadores atualizados");
      setIdsTarget(null);
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const mutCastingSave = useMutation({
    mutationFn: async () => {
      if (!castingForm) throw new Error("Formulário indisponível");
      if (!castingForm.nome.trim()) throw new Error("Informe o nome do casting");
      const payload: CastingInput = {
        nome: castingForm.nome,
        host_id: castingForm.host_id,
        discord_id: castingForm.discord_id,
        obs: castingForm.obs,
      };
      if (castingForm.id) await updateCasting(castingForm.id, payload);
      else await createCasting(payload);
    },
    onSuccess: () => {
      toast.success("Casting salvo");
      setCastingForm(null);
      invalidateCasting();
    },
    onError: (e) => toast.error(e.message),
  });

  const mutCastingDelete = useMutation({
    mutationFn: (id: string) => deleteCasting(id),
    onSuccess: () => {
      toast.success("Registro de casting excluído");
      invalidateCasting();
    },
    onError: (e) => toast.error(e.message),
  });

  /** Promove um registro de casting a usuário do painel com cargo Support. */
  const mutUpar = useMutation({
    mutationFn: async (row: CastingRow) => {
      const username = slugUsername(row.nome);
      if (!username) throw new Error("Nome do casting inválido para criar usuário");
      const res = await createUser({ data: { username, role: "support" as AppRole } });
      if (row.discord_id.trim() || row.host_id.trim()) {
        await setUserIdentifiers({
          data: {
            userId: res.id,
            discord_id: row.discord_id.trim(),
            host_id: row.host_id.trim(),
          },
        });
      }
      await deleteCasting(row.id);
      return { username, token: res.token };
    },
    onSuccess: (res) => {
      toast.success(`${res.username} promovido a Support`);
      setTokenGerado({ username: res.username, token: res.token });
      invalidate();
      invalidateCasting();
    },
    onError: (e) => toast.error(e.message),
  });

  const openAreaEditor = (user: UserRow) => {
    setAreaTarget(user);
    setSelectedAreas(user.areas);
    setSelectedLideres(user.areas.filter((area) => (user.areaNiveis ?? {})[area] === "lider"));
  };

  const openIdsEditor = (user: UserRow) => {
    setIdsTarget(user);
    setDiscordId(user.discord_id);
    setHostId(user.host_id);
  };

  const openRename = (user: UserRow) => {
    setRenameTarget(user);
    setNovoNome(user.username);
  };

  const toggleSelectedArea = (area: string) => {
    setSelectedAreas((current) => {
      if (current.includes(area)) {
        setSelectedLideres((lid) => lid.filter((item) => item !== area));
        return current.filter((item) => item !== area);
      }
      return [...current, area];
    });
  };

  /** Define se o usuário é líder ou auxiliar na área marcada */
  const setNivelArea = (area: string, nivel: "lider" | "auxiliar") => {
    setSelectedLideres((current) =>
      nivel === "lider"
        ? current.includes(area)
          ? current
          : [...current, area]
        : current.filter((item) => item !== area),
    );
  };

  const areasDisponiveis = useMemo(
    () =>
      areasList ??
      AREAS.map((a, i) => ({ key: a.key, label: a.label, emoji: a.emoji, ordem: i + 1 })),
    [areasList],
  );

  const areaLabel = (area: string) => {
    const found = areasDisponiveis.find((a) => a.key === area);
    if (found) return `${found.emoji} ${found.label}`;
    return `${AREA_EMOJIS[area] ?? "•"} ${AREA_LABELS[area as keyof typeof AREA_LABELS] ?? area}`;
  };

  /** Equipe = usuários do painel, sempre ordenados pela hierarquia de cargos */
  const linhas: UserRow[] = useMemo(() => {
    const lista = [...((users ?? []) as UserRow[])];
    return lista.sort(
      (a, b) =>
        ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
        a.username.localeCompare(b.username, "pt-BR"),
    );
  }, [users]);

  const areaStats = useMemo(() => {
    const keys = Array.from(new Set(linhas.flatMap((u) => u.areas)));
    return keys
      .map((key) => ({
        area: key,
        label: areaLabel(key),
        total: linhas.filter((u) => u.areas.includes(key)).length,
      }))
      .sort((a, b) => a.total - b.total);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas, areasDisponiveis]);
  const maxArea = Math.max(1, ...areaStats.map((a) => a.total));

  // planilha do Google sempre igual à Equipe (Coordinator+ reenvia sozinho quando algo muda)
  const { username: meuNome } = useMenu();
  const podeSincronizar = isCoordinatorPlus(myRole);
  const sincronia = useSincroniaPlanilha(linhas, areaLabel, podeSincronizar, meuNome);

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return linhas.filter((u) => {
      if (cargoFiltro !== "todos" && u.role !== cargoFiltro) return false;
      if (areaFiltro !== "todas" && !u.areas.includes(areaFiltro)) return false;
      if (!q) return true;
      return [u.username, ROLE_LABELS[u.role], u.host_id, u.discord_id, ...u.areas]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [linhas, busca, areaFiltro, cargoFiltro]);

  const castingFiltrado = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const lista = (casting ?? []) as CastingRow[];
    if (!q) return lista;
    return lista.filter((r) =>
      [r.nome, r.host_id, r.discord_id, r.obs].join(" ").toLowerCase().includes(q),
    );
  }, [casting, busca]);

  if (loadingRole) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="size-8 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
      </div>
    );
  }

  if (!podeVer) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <Lock className="size-10 text-muted-foreground" />
        <h1 className="text-xl font-semibold text-foreground font-display">Acesso restrito</h1>
        <p className="text-sm text-muted-foreground">
          Você não tem permissão para acessar a gestão da equipe.
        </p>
        <button
          onClick={() => void navigate({ to: "/" })}
          className="mt-2 flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground"
        >
          Voltar ao início
        </button>
      </div>
    );
  }

  return (
    <div className="pagina space-y-4">
      <PageHeader
        title="Equipe"
        subtitle="Usuários do painel organizados por cargo, áreas e controle de casting."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {isFounder ? <BotaoReiniciarSite /> : null}
            <label className="campo-busca w-64">
              <Search className="size-[15px] shrink-0" strokeWidth={1.75} />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar nome, ID, cargo, área..."
                aria-label="Buscar na equipe"
              />
            </label>
            {isFounder ? <PuxarCommit /> : null}
            <a
              href={urlPlanilhaEquipe}
              target="_blank"
              rel="noreferrer"
              className="pilula rounded-full"
              title="Abrir a lista da Equipe no Google Sheets"
            >
              <Sheet className="size-3.5" /> Abrir planilha
            </a>
            {podeCriar && aba === "casting" ? (
              <button
                onClick={() => setCastingForm({ id: null, ...EMPTY_CASTING })}
                className="flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground"
              >
                <Plus className="size-4" /> Novo casting
              </button>
            ) : null}
            {podeCriar && aba === "equipe" ? (
              <button
                onClick={() => {
                  setNovoUser("");
                  setNovoRole("staff");
                  setNovoOpen(true);
                }}
                className="flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground"
              >
                <UserPlus className="size-4" /> Criar usuário
              </button>
            ) : null}
          </div>
        }
      />

      {/* números da equipe, no padrão da tela inicial */}
      <Indices>
        <Indice valor={linhas.length} titulo="Equipe" icone={Users} />
        <Indice
          valor={
            linhas.filter((u) =>
              (["founder", "c_level", "direcao", "coordinator"] as AppRole[]).includes(u.role),
            ).length
          }
          titulo="Coordenação+"
          icone={Crown}
        />
        <Indice valor={areaStats.length} titulo="Áreas ativas" icone={BarChart3} />
        <Indice valor={(casting ?? []).length} titulo="Casting" icone={Clapperboard} />
      </Indices>

      {/* Abas */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="segmentos" role="tablist" aria-label="Seções da equipe">
          {ABAS.map((a) => (
            <button
              key={a.key}
              type="button"
              role="tab"
              aria-selected={aba === a.key}
              onClick={() => setAba(a.key)}
            >
              <a.icon className="size-3.5" /> {a.label}
            </button>
          ))}
        </div>
        {aba === "equipe" && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="segmentos" role="group" aria-label="Modo de visualização">
              {(
                [
                  { v: "org", icon: Network, label: "Organograma" },
                  { v: "tabela", icon: Table2, label: "Tabela" },
                ] as const
              ).map((o) => (
                <button
                  key={o.v}
                  onClick={() => trocarVisao(o.v)}
                  title={o.label}
                  aria-label={o.label}
                  aria-pressed={visao === o.v}
                  className="!w-9 justify-center !px-0"
                >
                  <o.icon className="size-4" strokeWidth={1.7} />
                </button>
              ))}
            </div>
            <div className="w-48">
              <MinimalSelect
                value={cargoFiltro}
                onChange={setCargoFiltro}
                className="pilula rounded-full"
                options={[
                  { value: "todos", label: "Todos os cargos" },
                  ...ROLE_ORDER.map((r) => ({ value: r, label: ROLE_LABELS[r] })),
                ]}
              />
            </div>
            <div className="w-48">
              <MinimalSelect
                value={areaFiltro}
                onChange={setAreaFiltro}
                className="pilula rounded-full"
                options={[
                  { value: "todas", label: "Todas as áreas" },
                  ...areaStats.map((a) => ({ value: a.area, label: a.label })),
                ]}
              />
            </div>
          </div>
        )}
      </div>

      <div className="glass hc">
        {aba === "planilha" ? (
          <PlanilhaEquipe sincronia={sincronia} podeSincronizar={podeSincronizar} />
        ) : aba === "arquivados" ? (
          <UsuariosArquivados busca={busca} />
        ) : loadingUsers || (aba === "casting" && loadingCasting) ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            Carregando equipe...
          </p>
        ) : aba === "equipe" && visao === "org" ? (
          <div className="p-3">
            <TeamOrgChart
              users={filtradas}
              areas={areasDisponiveis}
              selectedId={selecionado?.id ?? null}
              onSelect={setSelecionado}
            />
          </div>
        ) : aba === "equipe" ? (
          <TabelaEquipe
            usuarios={filtradas}
            anota={anota}
            anotacoes={anotacoes}
            isFounder={isFounder}
            podeEditar={podeEditar}
            podeExcluir={podeExcluir}
            onCargo={(u, role) => mutRole.mutate({ userId: u.id, role })}
            onRenomear={openRename}
            onIds={openIdsEditor}
            onAreas={openAreaEditor}
            onToken={setResetTarget}
            onExcluir={(u) => {
              const motivo = pedirMotivoExclusao(u.username);
              if (motivo !== null) mutDelete.mutate({ userId: u.id, motivo });
            }}
            areaLabel={areaLabel}
          />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/[0.06] text-left text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-3">
                <th className="px-4 py-3">Casting</th>
                <th className="px-4 py-3">ID Host</th>
                <th className="px-4 py-3">ID Discord</th>
                <th className="px-4 py-3">Observação</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {castingFiltrado.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    Nenhum registro de casting.
                  </td>
                </tr>
              ) : (
                castingFiltrado.map((r) => (
                  <tr
                    key={r.id}
                    className="border-b border-white/[0.06] last:border-0 hover:bg-white/[0.03]"
                  >
                    <td className="px-4 py-2.5 font-semibold text-foreground">{r.nome || "—"}</td>
                    <td className="px-4 py-2.5">
                      <CopyValue value={r.host_id} />
                    </td>
                    <td className="px-4 py-2.5">
                      <CopyValue value={r.discord_id} />
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{r.obs || "—"}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1.5">
                        {podeEditar ? (
                          <button
                            onClick={() =>
                              setCastingForm({
                                id: r.id,
                                nome: r.nome,
                                host_id: r.host_id,
                                discord_id: r.discord_id,
                                obs: r.obs,
                              })
                            }
                            title="Editar casting"
                            className="hc-seta"
                          >
                            <Pencil className="size-3.5" />
                          </button>
                        ) : null}
                        {podeCriar ? (
                          <button
                            onClick={() => {
                              const username = slugUsername(r.nome);
                              if (!username) {
                                toast.error("Nome do casting inválido para criar usuário");
                                return;
                              }
                              if (
                                confirm(
                                  `Upar "${r.nome}" para Support? Será criado o usuário "${username}" e o registro sairá do casting.`,
                                )
                              ) {
                                mutUpar.mutate(r);
                              }
                            }}
                            disabled={mutUpar.isPending}
                            title="Upar para Support"
                            className="hc-seta disabled:opacity-50"
                          >
                            <ArrowUpCircle className="size-3.5" />
                          </button>
                        ) : null}
                        {podeExcluir ? (
                          <button
                            onClick={() => {
                              if (confirm(`Excluir o casting "${r.nome}"?`))
                                mutCastingDelete.mutate(r.id);
                            }}
                            title="Excluir casting"
                            className="hc-seta hover:!border-destructive/40 hover:!bg-destructive/10 hover:!text-destructive"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Modal renomear usuário */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[22px] glass-modal p-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2 className="flex min-w-0 items-center gap-3">
                <span className="hc-icone">
                  <AtSign className="size-4" strokeWidth={1.75} />
                </span>
                <span className="hc-titulo">Renomear {renameTarget.username}</span>
              </h2>
              <button onClick={() => setRenameTarget(null)} aria-label="Fechar" className="hc-seta">
                <X className="size-3.5" />
              </button>
            </div>
            <label className="hc-sobre mb-1.5 block">Novo usuário</label>
            <input
              value={novoNome}
              onChange={(e) => setNovoNome(e.target.value)}
              placeholder="ex: lelet"
              className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-sm text-foreground outline-none focus:border-white/30"
            />
            <p className="mt-2 text-xs text-muted-foreground">
              O login passa a ser feito com o novo nome. A senha atual continua a mesma.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setRenameTarget(null)} className="pilula rounded-full">
                Cancelar
              </button>
              <button
                onClick={() => mutRename.mutate()}
                disabled={mutRename.isPending || novoNome.trim().length < 3}
                className="flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground disabled:opacity-50"
              >
                {mutRename.isPending ? "Salvando..." : "Salvar nome"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal casting */}
      {castingForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[22px] glass-modal p-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2 className="flex min-w-0 items-center gap-3">
                <span className="hc-icone">
                  <Clapperboard className="size-4" strokeWidth={1.75} />
                </span>
                <span className="hc-titulo">
                  {castingForm.id ? "Editar casting" : "Novo casting"}
                </span>
              </h2>
              <button onClick={() => setCastingForm(null)} aria-label="Fechar" className="hc-seta">
                <X className="size-3.5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="hc-sobre mb-1.5 block">Nome</label>
                <input
                  value={castingForm.nome}
                  onChange={(e) => setCastingForm({ ...castingForm, nome: e.target.value })}
                  className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-sm text-foreground outline-none focus:border-white/30"
                />
              </div>
              <div>
                <label className="hc-sobre mb-1.5 block">ID Host</label>
                <input
                  value={castingForm.host_id}
                  onChange={(e) => setCastingForm({ ...castingForm, host_id: e.target.value })}
                  className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-white/30"
                />
              </div>
              <div>
                <label className="hc-sobre mb-1.5 block">ID Discord</label>
                <input
                  value={castingForm.discord_id}
                  onChange={(e) => setCastingForm({ ...castingForm, discord_id: e.target.value })}
                  className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-white/30"
                />
              </div>
              <div>
                <label className="hc-sobre mb-1.5 block">Observação</label>
                <input
                  value={castingForm.obs}
                  onChange={(e) => setCastingForm({ ...castingForm, obs: e.target.value })}
                  className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-sm text-foreground outline-none focus:border-white/30"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setCastingForm(null)} className="pilula rounded-full">
                Cancelar
              </button>
              <button
                onClick={() => mutCastingSave.mutate()}
                disabled={mutCastingSave.isPending || !castingForm.nome.trim()}
                className="flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground disabled:opacity-50"
              >
                {mutCastingSave.isPending ? "Salvando..." : "Salvar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Central de permissões — apenas FOUNDER */}
      {isFounder && (
        <button
          type="button"
          onClick={() => setPermOpen(true)}
          className="glass hc group flex w-full items-center justify-between gap-4 p-5 text-left"
        >
          <span className="flex min-w-0 items-center gap-3">
            <span className="hc-icone">
              <ShieldCheck className="size-4" strokeWidth={1.75} />
            </span>
            <span className="min-w-0">
              <span className="hc-titulo block">Permissões</span>
              <span className="hc-nota mt-0.5 block">
                Cargos, áreas e o que cada um pode visualizar, criar, editar, excluir e aprovar.
              </span>
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-3">
            <span className="hidden sm:block">
              <span className="hc-selo tabular-nums">
                {ROLE_ORDER.length - 1} cargos · {areasDisponiveis.length} áreas
              </span>
            </span>
            <span className="hc-seta" aria-hidden>
              <ChevronRight className="size-3.5" />
            </span>
          </span>
        </button>
      )}

      {permOpen && isFounder && (
        <PermissoesModal
          onClose={() => {
            setPermOpen(false);
            setPermPessoa(null);
          }}
          {...(permPessoa ? { inicial: { aba: "usuarios" as const, userId: permPessoa } } : {})}
        />
      )}

      {/* Modal criar usuário */}
      {novoOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[22px] glass-modal p-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2 className="flex min-w-0 items-center gap-3">
                <span className="hc-icone">
                  <UserPlus className="size-4" strokeWidth={1.75} />
                </span>
                <span className="hc-titulo">Criar usuário</span>
              </h2>
              <button onClick={() => setNovoOpen(false)} aria-label="Fechar" className="hc-seta">
                <X className="size-3.5" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="hc-sobre mb-1.5 block">Usuário</label>
                <input
                  value={novoUser}
                  onChange={(e) => setNovoUser(e.target.value)}
                  placeholder="ex: joao.silva"
                  className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-sm text-foreground outline-none focus:border-white/30"
                />
              </div>
              <div>
                <label className="hc-sobre mb-1.5 block">Cargo</label>
                <MinimalSelect
                  value={novoRole}
                  onChange={(v) => setNovoRole(v as AppRole)}
                  className="rounded-xl"
                  options={ROLE_ORDER.filter((r) => isFounder || r !== "founder").map((r) => ({
                    value: r,
                    label: ROLE_LABELS[r],
                  }))}
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setNovoOpen(false)} className="pilula rounded-full">
                Cancelar
              </button>
              <button
                onClick={() => mutCreate.mutate()}
                disabled={mutCreate.isPending || novoUser.trim().length < 3}
                className="flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground disabled:opacity-50"
              >
                {mutCreate.isPending ? "Gerando token..." : "Criar e gerar token"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal IDs Discord / Host */}
      {idsTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[22px] glass-modal p-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2 className="flex min-w-0 items-center gap-3">
                <span className="hc-icone">
                  <IdCard className="size-4" strokeWidth={1.75} />
                </span>
                <span className="hc-titulo">IDs de {idsTarget.username}</span>
              </h2>
              <button onClick={() => setIdsTarget(null)} aria-label="Fechar" className="hc-seta">
                <X className="size-3.5" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="hc-sobre mb-1.5 block">ID Discord</label>
                <input
                  value={discordId}
                  onChange={(e) => setDiscordId(e.target.value)}
                  placeholder="ex: 285948123456789012"
                  className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-white/30"
                />
              </div>
              <div>
                <label className="hc-sobre mb-1.5 block">ID Host</label>
                <input
                  value={hostId}
                  onChange={(e) => setHostId(e.target.value)}
                  placeholder="ex: 1024"
                  className="w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-white/30"
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setIdsTarget(null)} className="pilula rounded-full">
                Cancelar
              </button>
              <button
                onClick={() => mutIds.mutate({ userId: idsTarget.id })}
                disabled={mutIds.isPending}
                className="flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground disabled:opacity-50"
              >
                {mutIds.isPending ? "Salvando..." : "Salvar IDs"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal gerar token (reset de senha) */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[22px] glass-modal p-6">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="flex min-w-0 items-center gap-3">
                <span className="hc-icone">
                  <KeyRound className="size-4" strokeWidth={1.75} />
                </span>
                <span className="hc-titulo">Gerar token de acesso</span>
              </h2>
              <button onClick={() => setResetTarget(null)} aria-label="Fechar" className="hc-seta">
                <X className="size-3.5" />
              </button>
            </div>
            <p className="mb-4 text-sm text-muted-foreground">
              Será gerado um novo token temporário para{" "}
              <strong className="text-foreground">{resetTarget.username}</strong>. A senha anterior
              deixa de funcionar e o usuário criará uma nova senha no próximo login.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setResetTarget(null)} className="pilula rounded-full">
                Cancelar
              </button>
              <button
                onClick={() => mutReset.mutate()}
                disabled={mutReset.isPending}
                className="flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground disabled:opacity-50"
              >
                {mutReset.isPending ? "Gerando..." : "Gerar token"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal token gerado */}
      {tokenGerado && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[22px] glass-modal p-6">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="flex min-w-0 items-center gap-3">
                <span className="hc-icone">
                  <KeyRound className="size-4" strokeWidth={1.75} />
                </span>
                <span className="hc-titulo">Token de acesso</span>
              </h2>
              <button onClick={() => setTokenGerado(null)} aria-label="Fechar" className="hc-seta">
                <X className="size-3.5" />
              </button>
            </div>
            <p className="mb-4 text-sm text-muted-foreground">
              Envie este token para{" "}
              <strong className="text-foreground">{tokenGerado.username}</strong>. Ele entra com o
              token no lugar da senha e criará a própria senha no primeiro acesso. Este token é
              exibido apenas agora.
            </p>
            <div className="hc-dentro flex items-center gap-2 px-3 py-2.5">
              <code className="flex-1 select-all break-all font-mono text-sm font-semibold text-foreground">
                {tokenGerado.token}
              </code>
              <button
                onClick={() => copiarToken(tokenGerado.token)}
                title="Copiar token"
                className="hc-seta !size-9"
              >
                <Copy className="size-4" />
              </button>
            </div>
            <div className="mt-6 flex justify-end">
              <button
                onClick={() => setTokenGerado(null)}
                className="flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal áreas do usuário */}
      {areaTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-[22px] glass-modal p-6">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="flex min-w-0 items-center gap-3">
                <span className="hc-icone">
                  <MapPin className="size-4" strokeWidth={1.75} />
                </span>
                <span className="hc-titulo">Áreas de {areaTarget.username}</span>
              </h2>
              <button
                onClick={() => {
                  setAreaTarget(null);
                  setSelectedAreas([]);
                }}
                aria-label="Fechar"
                className="hc-seta"
              >
                <X className="size-3.5" />
              </button>
            </div>
            <p className="mb-4 text-sm text-muted-foreground">
              Marque uma ou mais áreas e defina se o usuário é <b>Líder</b> ou <b>Auxiliar</b> em
              cada uma. As permissões das áreas somam com as do cargo.
            </p>
            <div className="grid max-h-80 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {areasDisponiveis.map((area) => {
                const checked = selectedAreas.includes(area.key);
                const isLider = selectedLideres.includes(area.key);
                return (
                  <div
                    key={area.key}
                    className={cn(
                      "rounded-xl border px-3 py-2 transition-colors",
                      checked
                        ? isLider
                          ? "border-amber-300/30 bg-amber-300/[0.06]"
                          : "border-white/20 bg-white/[0.06]"
                        : "border-white/[0.06] bg-white/[0.02]",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSelectedArea(area.key)}
                      className="flex w-full items-center justify-between gap-2 text-left text-sm font-semibold"
                    >
                      <span
                        className={cn(
                          "flex min-w-0 items-center gap-1.5 truncate",
                          checked ? "text-foreground" : "text-muted-foreground",
                        )}
                      >
                        {checked && isLider ? (
                          <Crown className="size-3.5 shrink-0 text-amber-300" />
                        ) : null}
                        <span className="truncate">
                          {area.emoji} {area.label}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "flex size-4 shrink-0 items-center justify-center rounded border",
                          checked
                            ? "border-transparent bg-foreground text-background"
                            : "border-white/[0.15]",
                        )}
                      >
                        {checked ? <Check className="size-3" /> : null}
                      </span>
                    </button>
                    {checked ? (
                      <div
                        className="segmentos mt-2 w-full"
                        role="group"
                        aria-label="Nível na área"
                      >
                        <button
                          type="button"
                          aria-pressed={isLider}
                          onClick={() => setNivelArea(area.key, "lider")}
                          className="flex-1 justify-center"
                        >
                          <Crown className="size-3" /> Líder
                        </button>
                        <button
                          type="button"
                          aria-pressed={!isLider}
                          onClick={() => setNivelArea(area.key, "auxiliar")}
                          className="flex-1 justify-center"
                        >
                          Auxiliar
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedAreas([]);
                  setSelectedLideres([]);
                }}
                className="pilula rounded-full"
              >
                Limpar áreas
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAreaTarget(null);
                    setSelectedAreas([]);
                    setSelectedLideres([]);
                  }}
                  className="pilula rounded-full"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() =>
                    mutArea.mutate({
                      userId: areaTarget.id,
                      areas: selectedAreas,
                      lideres: selectedLideres,
                    })
                  }
                  disabled={mutArea.isPending}
                  className="flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground disabled:opacity-50"
                >
                  {mutArea.isPending ? "Salvando..." : "Salvar áreas"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {aba === "equipe" &&
        selecionado &&
        (() => {
          const atual = linhas.find((u) => u.id === selecionado.id) ?? selecionado;
          return (
            <PersonDrawer
              user={atual}
              areas={areasDisponiveis}
              onClose={() => setSelecionado(null)}
              podeEditar={podeEditar}
              podeExcluir={podeExcluir}
              onRename={() => openRename(atual)}
              onEditIds={() => openIdsEditor(atual)}
              onEditAreas={() => openAreaEditor(atual)}
              onResetToken={() => setResetTarget(atual)}
              onPermissoes={
                isFounder
                  ? () => {
                      setPermPessoa(atual.id);
                      setPermOpen(true);
                    }
                  : undefined
              }
              onDelete={() => {
                const motivo = pedirMotivoExclusao(atual.username);
                if (motivo !== null) {
                  mutDelete.mutate({ userId: atual.id, motivo });
                  setSelecionado(null);
                }
              }}
            />
          );
        })()}
    </div>
  );
}
