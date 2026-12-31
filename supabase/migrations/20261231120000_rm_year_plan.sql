-- Linha do ano: plano por quarter dentro do objetivo (quarters, marcos e review).
-- Migração apenas aditiva: não altera nem apaga dados existentes.

-- Métrica principal do objetivo: o "real" de cada quarter é a soma das semanas dela.
ALTER TABLE public.rm_objectives
  ADD COLUMN IF NOT EXISTS plan_metric_id uuid
    REFERENCES public.rm_scorecard_metrics (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.rm_quarters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  objective_id uuid NOT NULL REFERENCES public.rm_objectives (id) ON DELETE CASCADE,
  -- Rótulo (Q1) e período (jan a mar) derivam de year + n.
  year smallint NOT NULL,
  n smallint NOT NULL CHECK (n BETWEEN 1 AND 4),
  target numeric CHECK (target IS NULL OR target >= 0),
  status text NOT NULL DEFAULT 'planejado'
    CHECK (status IN ('planejado', 'agora', 'revisado')),
  review_learned text,
  review_changed text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (objective_id, year, n)
);

-- Só um quarter "Agora" por objetivo.
CREATE UNIQUE INDEX IF NOT EXISTS idx_rm_quarters_one_current
  ON public.rm_quarters (objective_id)
  WHERE status = 'agora';

CREATE TABLE IF NOT EXISTS public.rm_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  quarter_id uuid NOT NULL REFERENCES public.rm_quarters (id) ON DELETE CASCADE,
  solution_id uuid REFERENCES public.rm_solutions (id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(btrim(title)) > 0),
  status text NOT NULL DEFAULT 'aberto'
    CHECK (status IN ('aberto', 'ok', 'parcial', 'nao')),
  moved boolean NOT NULL DEFAULT false,
  dropped boolean NOT NULL DEFAULT false,
  from_quarter_id uuid REFERENCES public.rm_quarters (id) ON DELETE SET NULL,
  pos double precision NOT NULL DEFAULT 1000,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT (moved AND dropped))
);

CREATE INDEX IF NOT EXISTS idx_rm_milestones_quarter
  ON public.rm_milestones (quarter_id, pos);

ALTER TABLE public.rm_quarters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rm_milestones ENABLE ROW LEVEL SECURITY;

-- Sem policy de DELETE nas duas tabelas: marco movido ou descartado fica no
-- histórico. (Remover o objetivo inteiro continua apagando em cascata.)
DROP POLICY IF EXISTS "rm_quarters_select" ON public.rm_quarters;
CREATE POLICY "rm_quarters_select" ON public.rm_quarters
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "rm_quarters_insert" ON public.rm_quarters;
CREATE POLICY "rm_quarters_insert" ON public.rm_quarters
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.rm_objectives o
      WHERE o.id = objective_id AND o.user_id = auth.uid()
    )
  );
DROP POLICY IF EXISTS "rm_quarters_update" ON public.rm_quarters;
CREATE POLICY "rm_quarters_update" ON public.rm_quarters
  FOR UPDATE USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.rm_objectives o
      WHERE o.id = objective_id AND o.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "rm_milestones_select" ON public.rm_milestones;
CREATE POLICY "rm_milestones_select" ON public.rm_milestones
  FOR SELECT USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "rm_milestones_insert" ON public.rm_milestones;
CREATE POLICY "rm_milestones_insert" ON public.rm_milestones
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.rm_quarters q
      WHERE q.id = quarter_id AND q.user_id = auth.uid()
    )
  );
DROP POLICY IF EXISTS "rm_milestones_update" ON public.rm_milestones;
CREATE POLICY "rm_milestones_update" ON public.rm_milestones
  FOR UPDATE USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.rm_quarters q
      WHERE q.id = quarter_id AND q.user_id = auth.uid()
    )
  );

DROP TRIGGER IF EXISTS rm_quarters_touch ON public.rm_quarters;
CREATE TRIGGER rm_quarters_touch
  BEFORE UPDATE ON public.rm_quarters
  FOR EACH ROW EXECUTE PROCEDURE public.rm_touch_updated_at();

DROP TRIGGER IF EXISTS rm_milestones_touch ON public.rm_milestones;
CREATE TRIGGER rm_milestones_touch
  BEFORE UPDATE ON public.rm_milestones
  FOR EACH ROW EXECUTE PROCEDURE public.rm_touch_updated_at();

-- Fecha o review numa transação só: ou tudo muda, ou nada muda.
-- p_decisions: { "<id do marco>": "levar" | "descartar" }
CREATE OR REPLACE FUNCTION public.rm_close_quarter_review(
  p_quarter_id uuid,
  p_decisions jsonb,
  p_learned text,
  p_changed text
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_q public.rm_quarters%ROWTYPE;
  v_next_id uuid;
  v_base double precision;
BEGIN
  SELECT * INTO v_q FROM public.rm_quarters
  WHERE id = p_quarter_id AND user_id = auth.uid()
  FOR UPDATE;
  IF v_q.id IS NULL THEN
    RAISE EXCEPTION 'quarter não encontrado';
  END IF;
  IF v_q.status <> 'agora' THEN
    RAISE EXCEPTION 'só o quarter atual pode ser revisado';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.rm_milestones m
    WHERE m.quarter_id = v_q.id AND NOT m.moved AND NOT m.dropped
      AND m.status <> 'ok'
      AND coalesce(p_decisions ->> m.id::text, '') NOT IN ('levar', 'descartar')
  ) THEN
    RAISE EXCEPTION 'decida o que fazer com cada marco não atingido';
  END IF;

  SELECT id INTO v_next_id FROM public.rm_quarters
  WHERE objective_id = v_q.objective_id AND year = v_q.year AND n = v_q.n + 1;

  -- No Q4 não há quarter seguinte: o marco fica só marcado como levado.
  IF v_next_id IS NOT NULL THEN
    SELECT coalesce(max(pos), 0) INTO v_base
    FROM public.rm_milestones WHERE quarter_id = v_next_id;

    INSERT INTO public.rm_milestones
      (user_id, quarter_id, solution_id, title, from_quarter_id, pos)
    SELECT m.user_id, v_next_id, m.solution_id, m.title, v_q.id,
           v_base + 1000 * row_number() OVER (ORDER BY m.pos, m.created_at)
    FROM public.rm_milestones m
    WHERE m.quarter_id = v_q.id AND NOT m.moved AND NOT m.dropped
      AND m.status <> 'ok' AND p_decisions ->> m.id::text = 'levar';
  END IF;

  UPDATE public.rm_milestones m
  SET moved = (p_decisions ->> m.id::text = 'levar'),
      dropped = (p_decisions ->> m.id::text = 'descartar')
  WHERE m.quarter_id = v_q.id AND NOT m.moved AND NOT m.dropped
    AND m.status <> 'ok';

  UPDATE public.rm_quarters
  SET status = 'revisado',
      review_learned = nullif(btrim(p_learned), ''),
      review_changed = nullif(btrim(p_changed), ''),
      reviewed_at = now()
  WHERE id = v_q.id;

  UPDATE public.rm_quarters SET status = 'agora' WHERE id = v_next_id;
END;
$$;

REVOKE ALL ON FUNCTION public.rm_close_quarter_review(uuid, jsonb, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rm_close_quarter_review(uuid, jsonb, text, text) TO authenticated;

COMMENT ON TABLE public.rm_quarters IS 'Rootmap Linha do ano: meta, status e review de cada quarter de um objetivo.';
COMMENT ON TABLE public.rm_milestones IS 'Rootmap Linha do ano: marcos de um quarter. Nunca são apagados ao mover/descartar.';
