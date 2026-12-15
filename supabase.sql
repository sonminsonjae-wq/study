-- Authentication > Sign In / Providers에서 Anonymous Sign-Ins를 켜세요.
begin;
create table public.focus_sessions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  date date not null,
  minutes bigint not null check (minutes > 0),
  deposit bigint not null check (deposit > 0),
  rate bigint not null check (rate > 0),
  loss bigint not null check (loss between 0 and deposit),
  status text not null check (status in ('성공','실패','미확인'))
);
alter table public.focus_sessions enable row level security;
revoke all on public.focus_sessions from public, anon, authenticated;
grant select, insert on public.focus_sessions to authenticated;
create policy read_own on public.focus_sessions for select to authenticated
  using ((select auth.uid()) = user_id);
create policy insert_own on public.focus_sessions for insert to authenticated
  with check ((select auth.uid()) = user_id);
commit;
