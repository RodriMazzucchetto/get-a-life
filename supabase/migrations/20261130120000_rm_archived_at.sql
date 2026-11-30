-- Soft-archive para problemas (oportunidades), soluções e tasks do Rootmap.
-- Itens arquivados saem da visualização padrão e continuam recuperáveis.

ALTER TABLE public.rm_opportunities
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

ALTER TABLE public.rm_solutions
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

ALTER TABLE public.rm_tasks
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_rm_opportunities_active
  ON public.rm_opportunities (objective_id, pos)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_rm_solutions_active
  ON public.rm_solutions (opportunity_id, pos)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_rm_tasks_active
  ON public.rm_tasks (user_id, status, completed, pos)
  WHERE archived_at IS NULL;
