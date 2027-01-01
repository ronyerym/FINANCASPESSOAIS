-- Testes do banco. Rode com tests/run-database-tests.sh (PostgreSQL local, não no Supabase de produção).
\set ON_ERROR_STOP on
create or replace function pg_temp.eq(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FALHOU: % (obtido %, esperado %)', msg, a, b; end if;
  raise notice 'ok - %', msg; end $$;

insert into auth.users(id,email) values ('00000000-0000-0000-0000-00000000000a','a@t.dev'),('00000000-0000-0000-0000-00000000000b','b@t.dev');
select pg_temp.eq((select count(*) from cf_financial_months), 24::bigint, '12 meses criados por usuário');

set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a"}';
create or replace function pg_temp.mid(n int) returns uuid language sql as $$ select id from public.cf_financial_months where month = n $$;
create or replace function pg_temp.add(n int, cat text, v numeric) returns uuid language sql as $$
  insert into public.cf_expenses(user_id,financial_month_id,category,description,amount)
  values (auth.uid(), pg_temp.mid(n), cat, 'teste', v) returning id $$;

update cf_financial_months set salary=6000, dividends=500, extra=500 where month=1;
select pg_temp.add(1,'fixas',5000);
select pg_temp.eq((select carryover_balance from cf_financial_months where month=2), 2000.00, 'saldo positivo transportado');
update cf_financial_months set salary=6000 where month=2;
select pg_temp.add(2,'fixas',100);
select pg_temp.eq((select carryover_balance from cf_financial_months where month=3), 7900.00, 'cadeia positiva');

select pg_temp.add(1,'lazer',3000);  -- janeiro passa a -1000
select pg_temp.eq((select carryover_balance from cf_financial_months where month=2), 0.00, 'retroativo zera saldo positivo');
select pg_temp.eq((select amount from cf_expenses where is_carryover and financial_month_id=pg_temp.mid(2) and deleted_at is null), 1000.00, 'déficit lançado em Outros');
update cf_financial_months set extra=500 where month=1;  -- repetir não duplica
update cf_financial_months set extra=500 where month=1;
select pg_temp.eq((select count(*) from cf_expenses where is_carryover and financial_month_id=pg_temp.mid(2)), 1::bigint, 'sem duplicação');
select pg_temp.eq((select carryover_balance from cf_financial_months where month=3), 4900.00, 'meses seguintes atualizados');

update cf_expenses set deleted_at=now() where category='lazer';
select pg_temp.eq((select count(*) from cf_expenses where is_carryover and deleted_at is null), 0::bigint, 'exclusão remove o déficit automático');

-- mesma gravação reenviada (idempotência)
insert into cf_expenses(id,user_id,financial_month_id,category,description,amount)
  values ('11111111-1111-1111-1111-111111111111',auth.uid(),pg_temp.mid(5),'outros','x',10) on conflict (id) do nothing;
insert into cf_expenses(id,user_id,financial_month_id,category,description,amount)
  values ('11111111-1111-1111-1111-111111111111',auth.uid(),pg_temp.mid(5),'outros','x',10) on conflict (id) do nothing;
select pg_temp.eq((select count(*) from cf_expenses where financial_month_id=pg_temp.mid(5)), 1::bigint, 'reenvio não duplica');

do $$ begin
  begin insert into public.cf_expenses(user_id,financial_month_id,category,description,amount)
    values (auth.uid(), pg_temp.mid(1),'fixas','neg',-1); raise exception 'FALHOU'; exception when check_violation then raise notice 'ok - valor negativo recusado'; end;
  begin insert into public.cf_expenses(user_id,financial_month_id,category,description,amount)
    values (auth.uid(), pg_temp.mid(1),'fixas','   ',1); raise exception 'FALHOU'; exception when check_violation then raise notice 'ok - descrição vazia recusada'; end;
  begin update public.cf_financial_months set carryover_balance=999999; raise exception 'FALHOU'; exception when insufficient_privilege then raise notice 'ok - saldo transportado não é editável'; end;
  begin perform public.cf_recompute_year(auth.uid(),2027); raise exception 'FALHOU'; exception when insufficient_privilege then raise notice 'ok - função interna bloqueada'; end;
end $$;

-- checklist "concluído"
select pg_temp.eq((select completed from cf_expenses where id='11111111-1111-1111-1111-111111111111'), false, 'concluído começa desmarcado');
select sum(carryover_balance) as antes from cf_financial_months \gset
update cf_expenses set completed=true where id='11111111-1111-1111-1111-111111111111';
select pg_temp.eq((select row(completed, version, amount)::text from cf_expenses where id='11111111-1111-1111-1111-111111111111'), '(t,1,10.00)', 'marcar grava sem mudar valor nem versão');
select pg_temp.eq((select sum(carryover_balance) from cf_financial_months), :'antes'::numeric, 'marcar não altera saldos');

-- isolamento entre usuários
select id as a_month from cf_financial_months where month=1 \gset
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b"}';
select pg_temp.eq((select count(*) from cf_expenses), 0::bigint, 'B não vê despesas de A');
select pg_temp.eq((select count(*) from cf_financial_months), 12::bigint, 'B vê só os próprios meses');
update cf_financial_months set salary=1 where id=:'a_month';
do $$ begin
  begin insert into public.cf_expenses(user_id,financial_month_id,category,description,amount)
    values ('00000000-0000-0000-0000-00000000000a', gen_random_uuid(),'fixas','x',1); raise exception 'FALHOU';
    exception when insufficient_privilege or foreign_key_violation then raise notice 'ok - B não grava em nome de A'; end;
end $$;
reset role;
select pg_temp.eq((select salary from cf_financial_months where id=:'a_month'), 6000.00, 'B não alterou o mês de A');
set role anon;
do $$ begin
  begin perform 1 from public.cf_expenses; raise exception 'FALHOU'; exception when insufficient_privilege then raise notice 'ok - anônimo sem acesso'; end;
end $$;
