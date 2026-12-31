-- Controle Financeiro Pessoal 2027 — Supabase/PostgreSQL
-- Execute no SQL Editor do Supabase.

create extension if not exists pgcrypto;

create table if not exists public.financial_months (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  year integer not null check (year >= 2027),
  month integer not null check (month between 1 and 12),
  salary numeric(14,2) not null default 0 check (salary >= 0),
  dividends numeric(14,2) not null default 0 check (dividends >= 0),
  extra numeric(14,2) not null default 0 check (extra >= 0),
  carryover_balance numeric(14,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, year, month)
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  financial_month_id uuid not null references public.financial_months(id) on delete cascade,
  category text not null check (category in ('fixas','meninas','investimentos','outros','lazer')),
  description text not null check (char_length(trim(description)) > 0),
  amount numeric(14,2) not null check (amount >= 0),
  is_carryover boolean not null default false,
  source_month_id uuid references public.financial_months(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists one_carryover_per_source_month
  on public.expenses (financial_month_id, source_month_id)
  where is_carryover = true and source_month_id is not null;

create table if not exists public.financial_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  fixed_and_family_percentage numeric(5,2) not null default 50,
  investment_percentage numeric(5,2) not null default 25,
  other_percentage numeric(5,2) not null default 12.5,
  leisure_percentage numeric(5,2) not null default 12.5,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.financial_months enable row level security;
alter table public.expenses enable row level security;
alter table public.financial_settings enable row level security;

drop policy if exists "Users manage own financial months" on public.financial_months;
create policy "Users manage own financial months" on public.financial_months
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own expenses" on public.expenses;
create policy "Users manage own expenses" on public.expenses
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own settings" on public.financial_settings;
create policy "Users manage own settings" on public.financial_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;

drop trigger if exists financial_months_updated_at on public.financial_months;
create trigger financial_months_updated_at before update on public.financial_months
for each row execute procedure public.set_updated_at();

drop trigger if exists expenses_updated_at on public.expenses;
create trigger expenses_updated_at before update on public.expenses
for each row execute procedure public.set_updated_at();

drop trigger if exists settings_updated_at on public.financial_settings;
create trigger settings_updated_at before update on public.financial_settings
for each row execute procedure public.set_updated_at();
