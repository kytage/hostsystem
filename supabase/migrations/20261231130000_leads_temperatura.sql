-- Captação: temperatura da organização (quente / morna / fria), o sinal que a explica e a data do sinal.
-- Só acrescenta colunas com valor padrão: nada que já existe é alterado ou apagado.
ALTER TABLE public.avancado_leads ADD COLUMN IF NOT EXISTS temperatura text NOT NULL DEFAULT '';
ALTER TABLE public.avancado_leads ADD COLUMN IF NOT EXISTS temperatura_motivo text NOT NULL DEFAULT '';
ALTER TABLE public.avancado_leads ADD COLUMN IF NOT EXISTS sinal_em text;
