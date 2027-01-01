# Controle Financeiro Pessoal 2027

Aplicação web (HTML, CSS e JavaScript, sem framework) com Supabase (PostgreSQL, login, RLS e tempo real).

## 1. Configurar o Supabase
As tabelas usam o prefixo `cf_` (`cf_profiles`, `cf_financial_months`, `cf_expenses`, `cf_financial_settings`), então não colidem com outras já existentes.

1. Crie um projeto em supabase.com (ou use um existente).
2. No **SQL Editor**, cole e execute `database/instalar-no-supabase.sql` (junta `schema.sql` e `policies.sql`).
3. Em **Authentication → URL Configuration**, coloque o endereço do site publicado em *Site URL* e em *Redirect URLs* (usado na confirmação de e-mail e na recuperação de senha).
4. Em **Project Settings → API**, copie a *Project URL* e a chave **publishable/anon**.
   Nunca use a chave *secret* / *service_role* no site.

## 2. Rodar no computador
Preencha `js/config.js` com a URL e a chave pública e rode `npm start`. Abrir o `index.html` direto do disco não funciona.

## 3. Publicar (Vercel ou Netlify)
1. Envie o projeto para um repositório no GitHub.
2. Na Vercel ou Netlify, importe o repositório (as configurações de build já estão em `vercel.json` / `netlify.toml`).
3. Crie as variáveis de ambiente `SUPABASE_URL` e `SUPABASE_ANON_KEY` (modelo em `env.example`) e publique.
4. Volte ao passo 1.3 com o endereço final.

Depois de criar a sua conta, você pode desligar novos cadastros em **Authentication → Sign In / Providers**.

## Regras financeiras adotadas
- Receitas = salário + dividendos + extra + saldo transportado (automático).
- Saldo positivo vai para o campo 4 do mês seguinte; negativo vira um lançamento somente leitura em **Outros**. O banco recalcula o ano todo a cada alteração.
- **Mês não preenchido** (sem receita digitada e sem despesa sua) recebe o saldo anterior, mas repassa **zero**. Ao preencher o mês, a cadeia continua.
- Percentuais usam só o salário. Se Fixas + Meninas passar de 50%, o excedente sai de Investimentos, Outros e Lazer na proporção 2:1:1. Acima de 100%, esses limites ficam zerados, com alerta crítico.
- Totais anuais contam apenas o que foi digitado, sem somar transferências de novo.
- Janeiro começa sem saldo anterior. Se tiver sobra de 2026, lance em **Extra**.

## Checklist de lançamentos
Cada despesa digitada tem um checkbox de “concluído” (coluna `completed`). Ele não altera nenhum cálculo. As transferências automáticas não têm checkbox; um lançamento duplicado nasce pendente.
Quem já tinha o banco instalado deve executar de novo `database/instalar-no-supabase.sql` (não apaga dados).

## Sincronização
Salvamento automático, atualização em tempo real (com consulta a cada 30 s como reserva) e fila de pendências quando a internet cai. A fila funciona com o app já aberto; **abrir** o app exige internet.
Se dois aparelhos editarem a mesma despesa, o app pergunta qual versão manter. Nas receitas e nos percentuais, vale a última gravação.

## Testes
- `npm test`: regras financeiras (testes 1 a 4 e 6).
- `npm run test:db`: transferências, idempotência e isolamento entre usuários em um PostgreSQL local.

## Estrutura
`js/calculations.js` e `js/transfers.js` (regras) · `js/sync.js` (sincronização) · `js/month.js` e `js/dashboard.js` (telas) · `js/finance.js` (textos de análise) · `js/auth.js`, `js/app.js`, `js/ui.js` · `database/` (SQL) · `tests/`.
