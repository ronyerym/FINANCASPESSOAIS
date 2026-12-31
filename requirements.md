# Requisitos — Controle Financeiro Pessoal 2027

## Produto
Aplicação web responsiva para acompanhar receitas, despesas, investimentos, lazer, orçamento e resultado financeiro dos 12 meses de 2027.

## Escopo funcional da primeira versão
- Dashboard anual com indicadores, evolução mensal e tabela dos 12 meses.
- Visão mensal com receitas (salário, dividendos, extra e saldo transportado).
- Despesas em cinco categorias: Fixas, Meninas, Investimentos, Outros e Lazer.
- Lançamentos com descrição e valor, edição, exclusão e duplicação.
- Cálculo automático de totais, saldo mensal e percentuais.
- Distribuição de orçamento baseada exclusivamente no salário: 50/25/12,5/12,5, com redistribuição proporcional 2:1:1.
- Transferência positiva para receitas do mês seguinte e déficit para Outros, sem duplicação.
- Painel especial de lazer, orçamento, consumo, status e barra de progresso.
- Relatório analítico com interpretação baseada nos números reais.
- Persistência local imediata para uso offline e estrutura preparada para persistência gerenciada no servidor.

## Integridade
Valores de lançamentos são não-negativos; descrições são obrigatórias; cálculos usam centavos/precisão decimal; transferências identificadas por origem e idempotentes; redistribuição não altera lançamentos.

## UX
Interface em português brasileiro, mobile-first, alto contraste, tipografia legível, feedback de salvamento, navegação simples entre dashboard e meses.
