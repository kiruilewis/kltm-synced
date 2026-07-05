-- Run this once in your Supabase project's SQL Editor
-- (left sidebar → SQL Editor → New query → paste this → Run)

create table if not exists public.kltm_data (
  user_id uuid references auth.users(id) on delete cascade not null,
  key text not null,
  value text not null,
  updated_at timestamptz default now(),
  primary key (user_id, key)
);

-- Row Level Security: each user can only ever read/write their own rows.
-- Without this, any logged-in user could read anyone else's data.
alter table public.kltm_data enable row level security;

create policy "Users can read their own data"
  on public.kltm_data for select
  using (auth.uid() = user_id);

create policy "Users can insert their own data"
  on public.kltm_data for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own data"
  on public.kltm_data for update
  using (auth.uid() = user_id);

create policy "Users can delete their own data"
  on public.kltm_data for delete
  using (auth.uid() = user_id);

-- Speeds up the "list keys with prefix" operation the app uses
create index if not exists kltm_data_user_key_idx on public.kltm_data (user_id, key);
