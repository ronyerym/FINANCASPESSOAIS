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
