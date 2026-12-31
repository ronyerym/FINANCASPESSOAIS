# Controle Financeiro Pessoal 2027

Aplicação web responsiva para acompanhar receitas, despesas, investimentos, lazer e resultado financeiro dos 12 meses de 2027.

## Requisitos

- Node.js 20 ou superior
- pnpm 10 ou npm 10
- Git

## Executar localmente

```bash
pnpm install
pnpm dev
```

Abra `http://localhost:3000` no navegador.

Para validar o projeto:

```bash
pnpm check
pnpm build
```

## Publicar o código no GitHub

1. Crie um repositório vazio no GitHub, por exemplo `controle-financeiro-2027`.
2. Na pasta deste projeto, execute:

```bash
git init
git add .
git commit -m "feat: controle financeiro pessoal 2027"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/controle-financeiro-2027.git
git push -u origin main
```

Não envie arquivos `.env`, senhas, tokens ou chaves privadas. O arquivo `.env.example` serve apenas como referência.

## Hospedagem recomendada

Para hospedar a aplicação completa com o servidor Express, use Vercel, Render ou Railway conectada ao repositório GitHub. O comando de build é `pnpm build` e o comando de inicialização é `pnpm start`. A aplicação utiliza a variável `PORT` fornecida pela plataforma.

Se usar uma hospedagem apenas estática, execute `pnpm build:static` e publique a pasta `dist/public`. Nesse modo, a interface funciona no navegador e salva os dados localmente no dispositivo; autenticação, banco de dados e sincronização entre dispositivos precisam de um backend configurado.

## Configurar o Supabase

As variáveis `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` são carregadas como secrets da hospedagem e não ficam gravadas no GitHub. O cliente público está em `client/src/lib/supabase.ts` e a configuração segura é exposta pelo servidor em `/api/platform/config.js`.

Para criar as tabelas no seu projeto Supabase, abra o **SQL Editor**, cole e execute o arquivo `database/supabase-schema.sql`. Ele cria meses financeiros, despesas, configurações, índices de idempotência e políticas RLS para que cada usuário acesse somente os próprios dados.

Ao hospedar fora do Manus, configure as mesmas variáveis no painel da plataforma:

```text
SUPABASE_URL=https://seu-projeto.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Use somente a chave `publishable` no navegador. Nunca coloque uma `service_role` key no frontend ou no repositório.

O projeto inclui a estrutura inicial do servidor Express, tRPC, Drizzle e autenticação do ambiente Manus. A camada Supabase e o schema RLS já estão preparados; a sincronização completa dos lançamentos da interface precisa ser conectada aos procedimentos CRUD da aplicação antes de usar o sistema em vários dispositivos.

## Organização principal

- `client/src/pages/Home.tsx`: dashboard, visão mensal e lançamentos.
- `client/src/index.css`: identidade visual e responsividade.
- `server/`: servidor Express/tRPC.
- `drizzle/`: schema e migrações do banco.
- `public/manus-routes.json`: rotas principais do site.
- `architecture.md`: decisões de arquitetura e design.
- `requirements.md`: requisitos consolidados do produto.

## Licença

MIT.
