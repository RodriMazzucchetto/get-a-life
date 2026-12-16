-- Esforço (1–5) como divisor do score de prioridade: score = (importância × urgência) / esforço
alter table public.os_tasks
  add column if not exists effort smallint
    check (effort between 1 and 5);
-- Tasks existentes recebem esforço 1 (divisor neutro)
update public.os_tasks set effort = 1 where effort is null;
