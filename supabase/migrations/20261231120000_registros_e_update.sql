-- /registros: controle administrativo dos comandos da staff (Manager+).
-- Cada comando que sai nas logs (item VIP, addcar) espera um registro com o motivo.
-- Também: voucher do site e registro manual. Vários comandos podem ser registrados juntos
-- num lote só (ex.: "ENTREGA DE ORGANIZAÇÃO", set Muni01).
--
-- UPDATE (Coordinator+): nome da versão editável, checklist na lateral e "limpar" (CEO+),
-- que arquiva os projetos e o checklist em vez de apagar.

-- ---------- Registros ----------

CREATE TABLE IF NOT EXISTS public.staff_registros (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- a log que gerou o registro (vazio no voucher e no manual); uma log só tem um registro
  log_id bigint UNIQUE,
  tipo text NOT NULL CHECK (tipo IN ('vip', 'addcar', 'voucher', 'manual')),
  -- quem deu o comando (da log: "#7 - Max Zakon")
  responsavel_id text NOT NULL DEFAULT '',
  responsavel_nome text NOT NULL DEFAULT '',
  -- quem recebeu e o que foi (item, veículo, tempo...)
  usuario text NOT NULL DEFAULT '',
  detalhe text NOT NULL DEFAULT '',
  log_em timestamptz,
  motivo text NOT NULL CHECK (length(trim(motivo)) > 0),
  org_set text NOT NULL DEFAULT '',
  -- registros feitos juntos (em massa) dividem o mesmo lote
  lote uuid,
  registrado_por uuid DEFAULT auth.uid(),
  registrado_por_nome text NOT NULL DEFAULT '',
  registrado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_staff_registros_em ON public.staff_registros (registrado_em DESC);
CREATE INDEX IF NOT EXISTS idx_staff_registros_lote ON public.staff_registros (lote);

GRANT SELECT, INSERT, DELETE ON public.staff_registros TO authenticated;
GRANT ALL ON public.staff_registros TO service_role;
ALTER TABLE public.staff_registros ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Manager+ ve os registros" ON public.staff_registros;
CREATE POLICY "Manager+ ve os registros"
  ON public.staff_registros FOR SELECT TO authenticated
  USING (public.is_manager_plus(auth.uid()));
DROP POLICY IF EXISTS "Manager+ registra" ON public.staff_registros;
CREATE POLICY "Manager+ registra"
  ON public.staff_registros FOR INSERT TO authenticated
  WITH CHECK (public.is_manager_plus(auth.uid()) AND registrado_por = auth.uid());
-- desfazer: quem registrou, ou Coordinator+
DROP POLICY IF EXISTS "Quem registrou ou Coordinator+ desfaz" ON public.staff_registros;
CREATE POLICY "Quem registrou ou Coordinator+ desfaz"
  ON public.staff_registros FOR DELETE TO authenticated
  USING (registrado_por = auth.uid() OR public.is_coordinator_plus(auth.uid()));

-- Os comandos que ainda esperam registro. Manager+ lê só estes canais das logs
-- (sem abrir as outras logs do servidor para eles).
CREATE OR REPLACE FUNCTION public.registros_logs_pendentes()
RETURNS TABLE (id bigint, canal text, mensagem text, criado_em timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT l.id, l.canal, l.mensagem, l.criado_em
  FROM public.server_logs l
  WHERE public.is_manager_plus(auth.uid())
    AND l.canal IN ('infos-players/itemadm-vip', 'staffs/addcar')
    AND NOT EXISTS (SELECT 1 FROM public.staff_registros r WHERE r.log_id = l.id)
  ORDER BY l.criado_em DESC
  LIMIT 3000
$$;
REVOKE ALL ON FUNCTION public.registros_logs_pendentes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registros_logs_pendentes() TO authenticated, service_role;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.staff_registros;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------- UPDATE ----------

-- nome da versão no topo da tela (ex.: "HOST 3.1")
CREATE TABLE IF NOT EXISTS public.update_config (
  chave text PRIMARY KEY,
  valor text NOT NULL DEFAULT '',
  atualizado_por uuid DEFAULT auth.uid(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.update_config (chave, valor) VALUES ('nome', 'HOST 3.0') ON CONFLICT (chave) DO NOTHING;
GRANT SELECT, INSERT, UPDATE ON public.update_config TO authenticated;
GRANT ALL ON public.update_config TO service_role;
ALTER TABLE public.update_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Coordinator+ ve e edita o update" ON public.update_config;
CREATE POLICY "Coordinator+ ve e edita o update"
  ON public.update_config FOR ALL TO authenticated
  USING (public.is_coordinator_plus(auth.uid()))
  WITH CHECK (public.is_coordinator_plus(auth.uid()));

-- checklist da lateral
CREATE TABLE IF NOT EXISTS public.update_checklist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  texto text NOT NULL CHECK (length(trim(texto)) > 0),
  feito boolean NOT NULL DEFAULT false,
  criado_por uuid DEFAULT auth.uid(),
  criado_em timestamptz NOT NULL DEFAULT now(),
  arquivado_em timestamptz,
  arquivo_versao text
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.update_checklist TO authenticated;
GRANT ALL ON public.update_checklist TO service_role;
ALTER TABLE public.update_checklist ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Coordinator+ usa o checklist do update" ON public.update_checklist;
CREATE POLICY "Coordinator+ usa o checklist do update"
  ON public.update_checklist FOR ALL TO authenticated
  USING (public.is_coordinator_plus(auth.uid()))
  WITH CHECK (public.is_coordinator_plus(auth.uid()));
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.update_checklist;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- limpar = arquivar (nada é apagado): os projetos saem da tela, guardados com o nome da versão
ALTER TABLE public.dev_tasks
  ADD COLUMN IF NOT EXISTS arquivado_em timestamptz,
  ADD COLUMN IF NOT EXISTS arquivo_versao text;

CREATE OR REPLACE FUNCTION public.limpar_update()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _versao text;
  _n integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role IN ('founder'::public.app_role, 'c_level'::public.app_role)
  ) THEN
    RAISE EXCEPTION 'Só CEO ou Founder pode limpar o Update.';
  END IF;
  SELECT valor INTO _versao FROM public.update_config WHERE chave = 'nome';
  UPDATE public.dev_tasks SET arquivado_em = now(), arquivo_versao = coalesce(_versao, '')
    WHERE arquivado_em IS NULL;
  GET DIAGNOSTICS _n = ROW_COUNT;
  UPDATE public.update_checklist SET arquivado_em = now(), arquivo_versao = coalesce(_versao, '')
    WHERE arquivado_em IS NULL;
  RETURN _n;
END
$$;
REVOKE ALL ON FUNCTION public.limpar_update() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.limpar_update() TO authenticated, service_role;
