create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  question_id text not null,
  answer text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.class_state (
  id text primary key default 'main',
  phase text not null default 'first',
  updated_at timestamptz not null default now()
);

insert into public.class_state (id, phase)
values ('main', 'first')
on conflict (id) do nothing;

alter table public.votes enable row level security;
alter table public.class_state enable row level security;

create policy "Allow classroom vote insert"
on public.votes for insert
to anon
with check (true);

create policy "Allow classroom vote read"
on public.votes for select
to anon
using (true);

create policy "Allow classroom state read"
on public.class_state for select
to anon
using (true);

create policy "Allow classroom state update"
on public.class_state for all
to anon
using (true)
with check (true);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'votes'
  ) then
    alter publication supabase_realtime add table public.votes;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'class_state'
  ) then
    alter publication supabase_realtime add table public.class_state;
  end if;
end $$;
