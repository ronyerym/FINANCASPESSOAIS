-- Instalação completa (também atualiza uma instalação anterior, sem apagar dados).
-- Cole tudo no SQL Editor do Supabase e clique em Run.
-- Todas as tabelas deste sistema começam com cf_ para não mexer em nada que já exista.

-- Controle Financeiro 2027 — estrutura do banco (Supabase / PostgreSQL)
-- Execute este arquivo ANTES de policies.sql, no SQL Editor do Supabase.
-- Pode ser executado mais de uma vez sem apagar dados.

create table if not exists public.cf_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);

create table if not exists public.cf_financial_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  fixed_and_family_percentage numeric(5,2) not null default 50,
  investment_percentage       numeric(5,2) not null default 25,
  other_percentage            numeric(5,2) not null default 12.5,
  leisure_percentage          numeric(5,2) not null default 12.5,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint percentages_valid check (
    fixed_and_family_percentage >= 0 and investment_percentage >= 0
    and other_percentage >= 0 and leisure_percentage >= 0
    and fixed_and_family_percentage + investment_percentage + other_percentage + leisure_percentage = 100)
);

create table if not exists public.cf_financial_months (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  year int not null check (year between 2000 and 2100),
  month int not null check (month between 1 and 12),
  salary    numeric(14,2) not null default 0 check (salary >= 0 and salary < 1000000000),
  dividends numeric(14,2) not null default 0 check (dividends >= 0 and dividends < 1000000000),
  extra     numeric(14,2) not null default 0 check (extra >= 0 and extra < 1000000000),
  carryover_balance numeric(14,2) not null default 0 check (carryover_balance >= 0),  -- calculado pelo banco
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, year, month),
  unique (id, user_id)
);

create table if not exists public.cf_expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  financial_month_id uuid not null,
  category text not null check (category in ('fixas','meninas','investimentos','outros','lazer')),
  description text not null check (length(btrim(description)) between 1 and 120),
  amount numeric(14,2) not null check (amount > 0),
  is_carryover boolean not null default false,
  source_month_id uuid references public.cf_financial_months(id) on delete cascade,
  version int not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- o mês do lançamento precisa pertencer ao mesmo usuário
  foreign key (financial_month_id, user_id) references public.cf_financial_months(id, user_id) on delete cascade,
  check (not is_carryover or (category = 'outros' and source_month_id is not null))
);

-- Checklist de acompanhamento (não entra em nenhum cálculo). Também atualiza instalações antigas.
alter table public.cf_expenses add column if not exists completed boolean not null default false;

-- Garante no máximo UM lançamento de saldo negativo por mês de destino.
create unique index if not exists cf_expenses_one_carryover on public.cf_expenses (financial_month_id) where is_carryover;
create index if not exists cf_expenses_user_month on public.cf_expenses (user_id, financial_month_id);

create or replace function public.cf_touch_row() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function public.cf_bump_version() returns trigger language plpgsql as $$
begin
  -- marcar/desmarcar "concluído" não cria conflito com uma edição feita em outro aparelho
  if (to_jsonb(new) - 'completed' - 'updated_at') is distinct from (to_jsonb(old) - 'completed' - 'updated_at') then
    new.version := old.version + 1;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists t_touch on public.cf_financial_months;
create trigger t_touch before update on public.cf_financial_months for each row execute function public.cf_touch_row();
drop trigger if exists t_touch on public.cf_financial_settings;
create trigger t_touch before update on public.cf_financial_settings for each row execute function public.cf_touch_row();
drop trigger if exists t_version on public.cf_expenses;
create trigger t_version before update on public.cf_expenses for each row execute function public.cf_bump_version();

-- ---------------------------------------------------------------------------
-- TRANSFERÊNCIA DE SALDOS
-- Recalcula o ano inteiro em sequência. É idempotente: rodar 1 ou 100 vezes
-- produz o mesmo resultado.
-- Regra: um mês só repassa saldo se estiver "preenchido" (tem receita digitada
-- ou lançamento feito pelo usuário). Mês não preenchido repassa zero.
-- ---------------------------------------------------------------------------
create or replace function public.cf_recompute_year(p_user uuid, p_year int)
returns void language plpgsql security definer set search_path = public as $$
declare
  m record;
  v_result numeric(14,2) := 0;   -- resultado repassado pelo mês anterior
  v_prev_id uuid;
  v_prev_month int;
  v_in numeric(14,2);
  v_manual numeric(14,2);
  v_count int;
  v_carry_in numeric(14,2);
  v_deficit numeric(14,2);
  v_names text[] := array['janeiro','fevereiro','março','abril','maio','junho','julho',
                          'agosto','setembro','outubro','novembro','dezembro'];
begin
  for m in select * from cf_financial_months where user_id = p_user and year = p_year order by month loop
    v_carry_in := greatest(v_result, 0);
    v_deficit  := greatest(-v_result, 0);

    update cf_financial_months set carryover_balance = v_carry_in
     where id = m.id and carryover_balance is distinct from v_carry_in;

    if v_deficit > 0 then
      insert into cf_expenses (user_id, financial_month_id, category, description, amount, is_carryover, source_month_id)
      values (p_user, m.id, 'outros', 'Saldo negativo transportado de ' || v_names[v_prev_month], v_deficit, true, v_prev_id)
      on conflict (financial_month_id) where is_carryover do update
        set amount = excluded.amount, description = excluded.description,
            source_month_id = excluded.source_month_id, deleted_at = null
        where cf_expenses.amount is distinct from excluded.amount or cf_expenses.deleted_at is not null;
    else
      update cf_expenses set deleted_at = now()
       where financial_month_id = m.id and is_carryover and deleted_at is null;
    end if;

    select coalesce(sum(amount), 0), count(*) into v_manual, v_count
      from cf_expenses where financial_month_id = m.id and deleted_at is null and not is_carryover;
    v_in := m.salary + m.dividends + m.extra;

    if v_in > 0 or v_count > 0 then
      v_result := v_in + v_carry_in - v_manual - v_deficit;
    else
      v_result := 0;
    end if;
    v_prev_id := m.id;
    v_prev_month := m.month;
  end loop;
end $$;

-- Serializa as gravações de um mesmo usuário (dois aparelhos ao mesmo tempo).
create or replace function public.cf_lock_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() = 1 and auth.uid() is not null then
    perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  end if;
  return null;
end $$;

create or replace function public.cf_after_month_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform cf_recompute_year(new.user_id, new.year);
  return null;
end $$;

create or replace function public.cf_after_expense_change() returns trigger language plpgsql security definer set search_path = public as $$
declare v_year int;
begin
  select year into v_year from cf_financial_months where id = new.financial_month_id;
  perform cf_recompute_year(new.user_id, v_year);
  return null;
end $$;

drop trigger if exists t_lock on public.cf_financial_months;
create trigger t_lock before insert or update on public.cf_financial_months for each statement execute function public.cf_lock_user();
drop trigger if exists t_lock on public.cf_expenses;
create trigger t_lock before insert or update on public.cf_expenses for each statement execute function public.cf_lock_user();

drop trigger if exists t_recompute on public.cf_financial_months;
create trigger t_recompute after update of salary, dividends, extra on public.cf_financial_months
  for each row when (pg_trigger_depth() = 0) execute function public.cf_after_month_change();
drop trigger if exists t_recompute on public.cf_expenses;
create trigger t_recompute after insert or update on public.cf_expenses
  for each row when (pg_trigger_depth() = 0) execute function public.cf_after_expense_change();

-- ---------------------------------------------------------------------------
-- Criação automática de perfil, configurações e 12 meses de 2027
-- ---------------------------------------------------------------------------
create or replace function public.cf_setup_account(p_user uuid, p_email text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into cf_profiles (id, email) values (p_user, p_email) on conflict (id) do nothing;
  insert into cf_financial_settings (user_id) values (p_user) on conflict (user_id) do nothing;
  insert into cf_financial_months (user_id, year, month)
    select p_user, 2027, g from generate_series(1, 12) g
    on conflict (user_id, year, month) do nothing;
end $$;

create or replace function public.cf_handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform cf_setup_account(new.id, new.email);
  return new;
end $$;

drop trigger if exists on_auth_user_created_finance on auth.users;
create trigger on_auth_user_created_finance after insert on auth.users
  for each row execute function public.cf_handle_new_user();

-- Chamada pelo aplicativo (cobre contas criadas antes deste script).
create or replace function public.cf_ensure_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  perform cf_setup_account(auth.uid(), auth.jwt() ->> 'email');
end $$;

-- Segurança: cada usuário só enxerga e altera os próprios registros.
-- Execute DEPOIS de schema.sql.

alter table public.cf_profiles           enable row level security;
alter table public.cf_financial_settings enable row level security;
alter table public.cf_financial_months   enable row level security;
alter table public.cf_expenses           enable row level security;

-- Privilégios mínimos (colunas calculadas pelo banco não podem ser gravadas pelo navegador)
revoke all on public.cf_profiles, public.cf_financial_settings, public.cf_financial_months, public.cf_expenses from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on public.cf_profiles, public.cf_financial_settings, public.cf_financial_months, public.cf_expenses to authenticated;
grant update (fixed_and_family_percentage, investment_percentage, other_percentage, leisure_percentage)
  on public.cf_financial_settings to authenticated;
grant update (salary, dividends, extra) on public.cf_financial_months to authenticated;
grant insert (id, user_id, financial_month_id, category, description, amount, completed) on public.cf_expenses to authenticated;
grant update (category, description, amount, deleted_at, completed) on public.cf_expenses to authenticated;

drop policy if exists own_select on public.cf_profiles;
create policy own_select on public.cf_profiles for select to authenticated using (id = auth.uid());

drop policy if exists own_select on public.cf_financial_settings;
create policy own_select on public.cf_financial_settings for select to authenticated using (user_id = auth.uid());
drop policy if exists own_update on public.cf_financial_settings;
create policy own_update on public.cf_financial_settings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists own_select on public.cf_financial_months;
create policy own_select on public.cf_financial_months for select to authenticated using (user_id = auth.uid());
drop policy if exists own_update on public.cf_financial_months;
create policy own_update on public.cf_financial_months for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists own_select on public.cf_expenses;
create policy own_select on public.cf_expenses for select to authenticated using (user_id = auth.uid());
drop policy if exists own_insert on public.cf_expenses;
create policy own_insert on public.cf_expenses for insert to authenticated
  with check (user_id = auth.uid() and not is_carryover);
-- lançamentos automáticos de transferência são somente leitura
drop policy if exists own_update on public.cf_expenses;
create policy own_update on public.cf_expenses for update to authenticated
  using (user_id = auth.uid() and not is_carryover) with check (user_id = auth.uid() and not is_carryover);

-- Funções internas não podem ser chamadas pelo navegador
revoke execute on function public.cf_recompute_year(uuid, int) from public, anon, authenticated;
revoke execute on function public.cf_setup_account(uuid, text) from public, anon, authenticated;
revoke execute on function public.cf_ensure_account() from public, anon;
grant execute on function public.cf_ensure_account() to authenticated;

-- Tempo real
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['cf_expenses','cf_financial_months','cf_financial_settings'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
