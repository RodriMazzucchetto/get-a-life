-- Scorecard: a meta é só um sinal (≥, ≤ ou =) e um número opcional.
-- target_mode e target_note deixam de ser usadas pelo app; os dados ficam guardados.

ALTER TABLE public.rm_scorecard_metrics
  DROP CONSTRAINT IF EXISTS rm_scorecard_metrics_target_mode_check;

ALTER TABLE public.rm_scorecard_metrics
  DROP CONSTRAINT IF EXISTS rm_scorecard_metrics_direction_check;
ALTER TABLE public.rm_scorecard_metrics
  ADD CONSTRAINT rm_scorecard_metrics_direction_check
  CHECK (direction IN ('up', 'down', 'eq'));
