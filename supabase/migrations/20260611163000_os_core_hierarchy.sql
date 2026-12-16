create table public.os_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  type text not null check (type in ('finance', 'growth', 'ops')),
  created_at timestamptz default now(),
  unique (project_id, type)
);
create table public.os_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  block_id uuid not null references public.os_blocks(id) on delete cascade,
  title text not null,
  description text,
  appetite_cycles integer,
  status text not null default 'active' check (status in ('active', 'achieved', 'abandoned')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create table public.os_cycles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  cycle_month date not null,
  status text not null default 'active' check (status in ('active', 'closed')),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (project_id, cycle_month)
);
create table public.os_bets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id uuid not null references public.os_goals(id) on delete cascade,
  cycle_id uuid references public.os_cycles(id) on delete set null,
  title text not null,
  pitch_objective text,
  pitch_outcome text,
  pitch_data text,
  impact_score smallint check (impact_score between 1 and 3),
  effort_score smallint check (effort_score between 1 and 3),
  priority_score numeric generated always as (
    case when effort_score > 0 then impact_score::numeric / effort_score::numeric else null end
  ) stored,
  status text not null default 'draft' check (status in (
    'draft', 'banked', 'rejected', 'on_course', 'deviating', 'executed', 'failed'
  )),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
