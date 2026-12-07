// Temperatura da organização (quente / morna / fria), já esfriando com o tempo.
import { Flame, Snowflake, Thermometer } from "lucide-react";
import { TEMPERATURAS, diasDoSinal, temperaturaAtual } from "@/avancado/shared/dominio";
import { formatarData } from "@/avancado/lib/datas";
import { cn } from "@/avancado/ui/kit";

type ComTemperatura = {
  temperatura?: string | null;
  temperatura_motivo?: string | null;
  sinal_em?: string | null;
};

const ICONES = { quente: Flame, morna: Thermometer, fria: Snowflake } as const;

/** Texto da dica: o sinal, quando foi e se já esfriou. */
export function dicaDaTemperatura(l: ComTemperatura): string {
  const atual = temperaturaAtual(l);
  const partes: string[] = [];
  const o = TEMPERATURAS.find((t) => t.id === atual);
  if (o) partes.push(`${o.nome}: ${o.dica}`);
  if (l.temperatura_motivo) partes.push(`Sinal: ${l.temperatura_motivo}`);
  const dias = diasDoSinal(l.sinal_em);
  if (l.sinal_em)
    partes.push(
      `Data do sinal: ${formatarData(l.sinal_em)}${dias !== null ? ` (há ${dias} ${dias === 1 ? "dia" : "dias"})` : ""}`,
    );
  if (l.temperatura && atual !== l.temperatura)
    partes.push(`Era ${l.temperatura} e esfriou com o tempo, sem sinal novo.`);
  return partes.join("\n");
}

/** Etiqueta da temperatura. Some quando a organização ainda não foi avaliada. */
export function EtiquetaTemperatura({
  l,
  pequena,
  className,
}: {
  l: ComTemperatura;
  pequena?: boolean;
  className?: string;
}) {
  const atual = temperaturaAtual(l);
  if (!atual) return null;
  const o = TEMPERATURAS.find((t) => t.id === atual)!;
  const Icone = ICONES[atual];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border font-medium",
        pequena ? "px-1.5 py-px text-[10.5px]" : "px-2 py-0.5 text-[11.5px]",
        className,
      )}
      style={{ color: o.cor, borderColor: `${o.cor}55`, background: `${o.cor}14` }}
      title={dicaDaTemperatura(l)}
    >
      <Icone size={pequena ? 11 : 12} aria-hidden />
      {o.nome}
    </span>
  );
}
