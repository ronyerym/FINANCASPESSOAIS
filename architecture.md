# Arquitetura e design

## Direção escolhida
**Editorial financeiro sereno**: painel claro, sofisticado e funcional, com navegação lateral e cartões de leitura rápida. Probabilidades exploratórias: 0,06 para neon fintech, 0,08 para dark terminal, 0,86 para editorial financeiro sereno.

## Design Movement
Dashboard editorial contemporâneo, com influência de relatórios de gestão e apps financeiros premium.

## Princípios
Hierarquia informacional forte; números com protagonismo; cor apenas para comunicar estado; ações rápidas sem esconder contexto.

## Paleta
Base marfim/cinza quente para reduzir fadiga. Verde profundo comunica segurança e progresso; azul petróleo organiza informação; âmbar sinaliza atenção; coral indica déficit. A cor proprietária é o verde “folha de caixa” #1f8a70.

## Layout
Shell com sidebar no desktop e barra superior compacta no mobile. Conteúdo em faixas horizontais: saudação e status, métricas, gráfico/tabela anual e detalhes mensais. A página mensal privilegia o fluxo “recebi → gastei → resultado”.

## Elementos de assinatura
Marca em monograma “F27”; cards com filete superior colorido por tipo; barras de orçamento com trilho neutro e marcador de limite.

## Interação e animação
Feedback de salvamento discreto, transições de 160ms e entrada suave dos cards. Sem animação ornamental em números financeiros; atualizações de totais são imediatas e legíveis.

## Tipografia
Inter para interface e números, com pesos 400/500/600/700. Títulos compactos e labels em caixa alta com espaçamento. Valores principais grandes, tabulares e alinhados à direita.

## Voz
Direta, tranquila e útil. Exemplo: “Seu mês está sob controle.” / “O lazer passou do limite; veja onde ajustar.”

## Arquitetura técnica
React + TypeScript + Tailwind/Vite no cliente; Express/tRPC/Drizzle no servidor; banco gerenciado MySQL do projeto para usuários e dados financeiros; camada de domínio centralizada para cálculos. A interface mantém um armazenamento local resiliente enquanto o fluxo autenticado de persistência de servidor é conectado.
