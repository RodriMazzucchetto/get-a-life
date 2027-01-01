-- Linha do ano: tema do quarter ("Arrumar a casa") e critério de fecho ("Fecha quando").
-- Migração apenas aditiva.

ALTER TABLE public.rm_quarters
  ADD COLUMN IF NOT EXISTS theme text,
  ADD COLUMN IF NOT EXISTS done_when text;
