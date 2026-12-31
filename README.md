# Controle Financeiro Pessoal 2027

Aplicação web responsiva para registrar receitas, despesas, investimentos e lazer, com persistência no Supabase e sincronização entre dispositivos.

## Recursos

- 12 meses de 2027.
- Receitas: salário, dividendos, extra e saldo transportado.
- Despesas dinâmicas em cinco categorias.
- Orçamento percentual calculado sobre o salário.
- Redistribuição proporcional quando Fixas + Meninas ultrapassam 50%.
- Painel de limite de lazer.
- Transferência automática de saldo positivo ou negativo para o mês seguinte.
- Resumo mensal e dashboard anual.
- Autenticação por e-mail e senha.
- Supabase PostgreSQL, RLS e atualização Realtime.

## 1. Configurar o Supabase

1. Crie um projeto em https://supabase.com.
2. Abra **SQL Editor**.
3. Execute todo o conteúdo de `database/schema.sql`.
4. Em **Project Settings → API**, copie a Project URL e a chave pública (publishable/anon).
5. Edite `js/config.js`:

```js
export const SUPABASE_URL = "https://SEU-PROJETO.supabase.co";
export const SUPABASE_ANON_KEY = "SUA_CHAVE_PUBLICA";
```

Use a Project URL raiz, sem `/rest/v1`. Nunca use a `service_role` key no navegador.

## 2. Executar localmente

Como a aplicação usa módulos JavaScript, abra a pasta por um servidor HTTP local. Uma opção:

```bash
python -m http.server 8080
```

Depois acesse `http://localhost:8080`.

Não abra o `index.html` diretamente como arquivo (`file://`).

## 3. Publicar no GitHub

1. Crie um repositório, por exemplo `controle-financeiro-2027`.
2. Envie todos os arquivos deste projeto.
3. Para publicar, conecte o repositório ao Vercel ou Netlify.
4. Configure a raiz do projeto como diretório de publicação. Não é necessário build para esta versão estática.

O GitHub Pages também pode hospedar a interface estática, mas Vercel/Netlify costumam simplificar domínio e deploy.

## 4. Regras de cálculo

- A soma de Fixas + Meninas tem referência original de 50% do salário.
- Investimentos: 25%; Outros: 12,5%; Lazer: 12,5%.
- O excedente acima de 50% é descontado das três categorias restantes na proporção 2:1:1.
- O cálculo não altera despesas já lançadas.
- O saldo positivo de um mês entra no campo Saldo do mês seguinte.
- O saldo negativo vira lançamento automático em Outros no mês seguinte.
- Dezembro é o último mês deste ciclo; seu resultado permanece como fechamento de 2027.

## 5. Observações

- A aplicação cria os 12 meses para cada usuário após o login.
- Os dados são isolados por usuário usando Row Level Security.
- A função SQL `recalculate_financial_year` deve existir para atualizar a cadeia de saldos.
- Configure confirmação de e-mail no Supabase conforme sua preferência de autenticação.
- A aplicação não implementa ainda exportação CSV/PDF, anexos de comprovantes ou recuperação de senha pela interface.

## Estrutura

```text
controle-financeiro-2027/
├── index.html
├── style.css
├── js/
│   ├── app.js
│   ├── config.js
│   ├── finance.js
│   └── supabase.js
├── database/
│   └── schema.sql
└── README.md
```
