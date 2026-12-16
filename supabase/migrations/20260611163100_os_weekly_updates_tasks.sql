create table public.os_bet_updates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  bet_id uuid not null references public.os_bets(id) on delete cascade,
  week_start date not null,
  status text not null check (status in ('on_course', 'deviating', 'executed', 'failed')),
  what_done text,
  blockers text,
  created_at timestamptz default now(),
  unique (bet_id, week_start)
);
create table public.os_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  bet_id uuid references public.os_bets(id) on delete set null,
  title text not null,
  description text,
  is_maintenance boolean not null default false,
  status text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  priority text,
  due_date timestamptz,
  completed_at timestamptz,
  pos double precision,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
