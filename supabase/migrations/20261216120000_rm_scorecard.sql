-- Scorecard semanal do Rootmap: métricas por empresa (projeto) e o valor de cada semana.
-- Migração apenas aditiva: cria tabelas novas, não altera nem apaga dados existentes.

CREATE TABLE IF NOT EXISTS public.rm_scorecard_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  -- SET NULL: apagar uma empresa não apaga a métrica nem o histórico dela.
  company_id uuid REFERENCES public.rm_companies (id) ON DELETE SET NULL,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  target numeric NOT NULL,
  direction text NOT NULL DEFAULT 'up' CHECK (direction IN ('up', 'down')),
  pos double precision NOT NULL DEFAULT 1000,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rm_scorecard_metrics_user_pos
  ON public.rm_scorecard_metrics (user_id, pos);

CREATE INDEX IF NOT EXISTS idx_rm_scorecard_metrics_company
  ON public.rm_scorecard_metrics (company_id);

CREATE TABLE IF NOT EXISTS public.rm_scorecard_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  metric_id uuid NOT NULL REFERENCES public.rm_scorecard_metrics (id) ON DELETE CASCADE,
  -- Segunda-feira da semana a que o valor se refere.
  week_start date NOT NULL CHECK (extract(isodow FROM week_start) = 1),
  value numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (metric_id, week_start)
);

CREATE INDEX IF NOT EXISTS idx_rm_scorecard_entries_user_week
  ON public.rm_scorecard_entries (user_id, week_start);

ALTER TABLE public.rm_scorecard_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rm_scorecard_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rm_scorecard_metrics_own" ON public.rm_scorecard_metrics;
CREATE POLICY "rm_scorecard_metrics_own" ON public.rm_scorecard_metrics
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "rm_scorecard_entries_own" ON public.rm_scorecard_entries;
CREATE POLICY "rm_scorecard_entries_own" ON public.rm_scorecard_entries
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.rm_scorecard_metrics m
      WHERE m.id = metric_id AND m.user_id = auth.uid()
    )
  );

DROP TRIGGER IF EXISTS rm_scorecard_metrics_touch ON public.rm_scorecard_metrics;
CREATE TRIGGER rm_scorecard_metrics_touch
  BEFORE UPDATE ON public.rm_scorecard_metrics
  FOR EACH ROW EXECUTE PROCEDURE public.rm_touch_updated_at();

DROP TRIGGER IF EXISTS rm_scorecard_entries_touch ON public.rm_scorecard_entries;
CREATE TRIGGER rm_scorecard_entries_touch
  BEFORE UPDATE ON public.rm_scorecard_entries
  FOR EACH ROW EXECUTE PROCEDURE public.rm_touch_updated_at();

COMMENT ON TABLE public.rm_scorecard_metrics IS 'Rootmap Scorecard: métricas semanais (meta, direção, empresa, arquivamento).';
COMMENT ON TABLE public.rm_scorecard_entries IS 'Rootmap Scorecard: valor de uma métrica numa semana (week_start = segunda-feira).';
