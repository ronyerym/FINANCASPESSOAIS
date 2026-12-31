-- Controle Financeiro Pessoal 2027
-- Execute no SQL Editor do Supabase.
create extension if not exists pgcrypto;

create table if not exists public.financial_months (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  year integer not null check (year = 2027),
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
  category text not null check (category in ('fixed','girls','investment','other','leisure')),
  description text not null default '',
  amount numeric(14,2) not null default 0 check (amount >= 0),
  is_carryover boolean not null default false,
  source_month_id uuid references public.financial_months(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint carryover_fields_consistent check (
    (is_carryover = false and source_month_id is null) or
    (is_carryover = true and source_month_id is not null and category = 'other')
  )
);

create unique index if not exists expenses_one_carryover_per_source
on public.expenses(user_id, financial_month_id, source_month_id)
where is_carryover = true;

create index if not exists expenses_user_month_idx on public.expenses(user_id, financial_month_id);
create index if not exists financial_months_user_year_idx on public.financial_months(user_id, year, month);

alter table public.financial_months enable row level security;
alter table public.expenses enable row level security;

drop policy if exists "Users manage own financial months" on public.financial_months;
create policy "Users manage own financial months" on public.financial_months
for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users manage own expenses" on public.expenses;
create policy "Users manage own expenses" on public.expenses
for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Recalcula toda a cadeia de saldos de 2027 dentro de uma transação.
-- Saldo positivo: carryover_balance do mês seguinte.
-- Saldo negativo: lançamento automático na categoria Outros do mês seguinte.
create or replace function public.recalculate_financial_year(p_year integer default 2027)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_month record;
  v_prev_net numeric(14,2) := 0;
  v_income numeric(14,2);
  v_expenses numeric(14,2);
  v_net numeric(14,2);
  v_next_id uuid;
begin
  if v_user is null then
    raise exception 'Autenticação obrigatória.';
  end if;
  if p_year <> 2027 then
    raise exception 'Este projeto está configurado para o ano de 2027.';
  end if;

  for v_month in
    select * from public.financial_months
    where user_id = v_user and year = p_year
    order by month
  loop
    -- Remove o lançamento automático anterior deste mês, antes de reconstruí-lo.
    delete from public.expenses
    where user_id = v_user
      and financial_month_id = v_month.id
      and is_carryover = true;

    update public.financial_months
      set carryover_balance = greatest(v_prev_net, 0),
          updated_at = now()
      where id = v_month.id and user_id = v_user;

    -- Se o mês anterior fechou negativo, registra o déficit em Outros.
    if v_prev_net < 0 then
      select id into v_next_id from public.financial_months
      where user_id = v_user and year = p_year and month = v_month.month - 1;
      insert into public.expenses(
        user_id, financial_month_id, category, description, amount,
        is_carryover, source_month_id
      ) values (
        v_user, v_month.id, 'other',
        'Saldo negativo transportado do mês anterior',
        abs(v_prev_net), true, v_next_id
      );
    end if;

    select coalesce(sum(amount),0) into v_expenses
    from public.expenses
    where user_id = v_user and financial_month_id = v_month.id;

    v_income := coalesce(v_month.salary,0) + coalesce(v_month.dividends,0)
                + coalesce(v_month.extra,0) + greatest(v_prev_net,0);
    v_net := v_income - v_expenses;
    v_prev_net := v_net;
  end loop;
end;
$$;

revoke all on function public.recalculate_financial_year(integer) from public;
grant execute on function public.recalculate_financial_year(integer) to authenticated;

-- Dados iniciais: os 12 meses são criados pelo aplicativo após o login.
