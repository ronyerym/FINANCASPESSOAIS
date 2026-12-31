// Textos analíticos, sempre derivados dos números lançados.
import { fmt, fmtPct } from './money.js';

export function monthAnalysis(m) {
  if (!m.filled && !m.items.length && !m.carryIn) return ['Este mês ainda não foi preenchido.'];
  const out = [];
  const next = m.month < 12;
  if (!m.filled) {
    out.push('Este mês ainda não foi preenchido. Enquanto não houver receita ou despesa digitada, nenhum saldo é repassado ao mês seguinte.');
    return out;
  }
  if (m.balance > 0) {
    out.push(`Você encerrou o mês com saldo positivo de ${fmt(m.balance)}. Suas receitas foram superiores às despesas.`
      + (next ? ' O valor será transportado automaticamente para o próximo mês.' : ''));
  } else if (m.balance < 0) {
    out.push(`Você encerrou o mês com saldo negativo de ${fmt(-m.balance)}. Seus gastos ultrapassaram suas receitas.`
      + (next ? ' O déficit será incorporado à categoria Outros do próximo mês.' : '')
      + ' Recomenda-se revisar os gastos variáveis.');
  } else {
    out.push('Você encerrou o mês em equilíbrio: receitas e despesas são iguais.');
  }
  const b = m.budget;
  if (!b.hasSalary) {
    out.push('Informe o salário para calcular os limites do orçamento.');
    return out;
  }
  if (b.critical) out.push('Alerta crítico: Despesas Fixas + Meninas superam 100% do salário. O orçamento está comprometido e os limites das demais categorias foram zerados.');
  else if (b.redistributed) out.push(`Despesas Fixas + Meninas passaram do planejado em ${fmtPct(b.excessPct)} do salário; os limites de Investimentos, Outros e Lazer foram reduzidos.`);
  for (const r of b.rows) {
    if (r.status.key !== 'over' || (r.key === 'fixasMeninas' && b.redistributed)) continue;
    const name = r.key === 'lazer' ? 'de lazer' : `de ${r.label}`;
    out.push(r.limit > 0
      ? `Seu orçamento ${name} foi ultrapassado em ${fmtPct(r.usage - 100)} (${fmt(r.spent - r.limit)}).`
      : `Há ${fmt(r.spent)} lançados em ${r.label}, mas o limite ajustado dessa categoria é zero.`);
  }
  return out;
}

export function annualAnalysis(year, s) {
  const filled = year.filter(m => m.filled);
  if (!filled.length) return ['Ainda não há meses preenchidos em 2027.'];
  const best = filled.reduce((a, b) => (b.balance > a.balance ? b : a));
  const worst = filled.reduce((a, b) => (b.balance < a.balance ? b : a));
  const out = [
    `${filled.length} ${filled.length === 1 ? 'mês preenchido' : 'meses preenchidos'}: ${fmt(s.received)} recebidos e ${fmt(s.spent)} em saídas (incluindo investimentos).`,
    `Saldo acumulado: ${fmt(s.balance)}.`,
  ];
  if (s.received > 0) out.push(`Você investiu ${fmtPct((s.totals.investimentos * 100) / s.received)} de tudo o que recebeu.`);
  if (filled.length > 1) out.push(`Maior saldo mensal: ${best.name} (${fmt(best.balance)}). Menor: ${worst.name} (${fmt(worst.balance)}).`);
  return out;
}
