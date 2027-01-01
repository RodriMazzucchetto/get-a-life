-- Scorecard: métrica North star e metas que não são um número semanal.
-- Nenhum dado existente muda: o padrão é a meta semanal de sempre.

ALTER TABLE public.rm_scorecard_metrics
  ADD COLUMN IF NOT EXISTS is_north_star boolean NOT NULL DEFAULT false,
  -- meta: bate ou não bate na semana · rumo: acumula até chegar ·
  -- definir: ainda sem número · acompanhar: nunca terá meta
  ADD COLUMN IF NOT EXISTS target_mode text NOT NULL DEFAULT 'meta',
  -- Texto curto ao lado da meta: "dólares", "depois de 4 semanas".
  ADD COLUMN IF NOT EXISTS target_note text,
  ALTER COLUMN target DROP NOT NULL;

ALTER TABLE public.rm_scorecard_metrics
  DROP CONSTRAINT IF EXISTS rm_scorecard_metrics_target_mode_check;
ALTER TABLE public.rm_scorecard_metrics
  ADD CONSTRAINT rm_scorecard_metrics_target_mode_check CHECK (
    (target_mode IN ('meta', 'rumo') AND target IS NOT NULL)
    OR (target_mode IN ('definir', 'acompanhar') AND target IS NULL)
  );
