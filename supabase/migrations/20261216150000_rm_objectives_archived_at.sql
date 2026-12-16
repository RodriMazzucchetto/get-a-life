-- Soft-archive de objetivos: um objetivo arquivado sai da vista e libera a
-- empresa/tag para um objetivo novo, sem apagar nada da árvore antiga.

ALTER TABLE public.rm_objectives
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

-- UNIQUE (user_id, tag) passa a valer só entre objetivos ativos.
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT con.conname
    FROM pg_constraint con
    WHERE con.conrelid = 'public.rm_objectives'::regclass
      AND con.contype = 'u'
      AND (
        SELECT array_agg(att.attname::text ORDER BY att.attname)
        FROM unnest(con.conkey) AS k(attnum)
        JOIN pg_attribute att
          ON att.attrelid = con.conrelid AND att.attnum = k.attnum
      ) = ARRAY['tag', 'user_id']
  LOOP
    EXECUTE format('ALTER TABLE public.rm_objectives DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_rm_objectives_user_tag_active
  ON public.rm_objectives (user_id, tag)
  WHERE archived_at IS NULL;

-- Um objetivo ativo por empresa (antes: um objetivo por empresa, ponto).
DROP INDEX IF EXISTS public.idx_rm_objectives_one_per_company;
CREATE UNIQUE INDEX IF NOT EXISTS idx_rm_objectives_one_active_per_company
  ON public.rm_objectives (company_id)
  WHERE company_id IS NOT NULL AND archived_at IS NULL;
