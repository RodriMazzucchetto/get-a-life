-- Scorecard: tipo do valor da métrica (número puro, porcentagem ou dinheiro).
ALTER TABLE public.rm_scorecard_metrics
  ADD COLUMN IF NOT EXISTS unit text NOT NULL DEFAULT 'number'
    CHECK (unit IN ('number', 'percent', 'money'));
