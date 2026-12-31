// Encadeamento dos saldos entre os meses. Mesma regra da função recompute_year() do banco:
// o banco é a fonte oficial; aqui o cálculo é repetido para a tela reagir na hora (e offline).
import { categoryTotals, budget, resultStatus, sum, DEFAULT_SETTINGS } from './calculations.js';

export const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho',
  'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/**
 * @param months   [{id, month, salary, dividends, extra}] em centavos
 * @param expenses [{id, monthId, category, description, amount, deleted, isCarryover}]
 * Lançamentos automáticos vindos do banco são ignorados e recalculados (nunca contam duas vezes).
 */
export function computeYear(months, expenses, settings = DEFAULT_SETTINGS) {
  let previous = 0;
  return [...months].sort((a, b) => a.month - b.month).map(m => {
    const manual = expenses.filter(e => e.monthId === m.id && !e.deleted && !e.isCarryover);
    const carryIn = Math.max(previous, 0);
    const deficit = Math.max(-previous, 0);
    const items = [...manual];
    if (deficit > 0) {
      items.unshift({
        id: `carry-${m.month}`, monthId: m.id, category: 'outros', amount: deficit, isCarryover: true,
        description: `Saldo negativo transportado de ${MONTHS[m.month - 2].toLowerCase()}`,
      });
    }
    const totals = categoryTotals(items);
    const newIncome = m.salary + m.dividends + m.extra;
    const income = newIncome + carryIn;
    const spent = sum(Object.values(totals));
    const balance = income - spent;
    const filled = newIncome > 0 || manual.length > 0;
    previous = filled ? balance : 0;
    return {
      ...m, name: MONTHS[m.month - 1], items, totals, carryIn, deficit, newIncome, income, spent, balance,
      filled, manualSpent: spent - deficit, status: resultStatus(balance), budget: budget(m.salary, totals, settings),
    };
  });
}

/** Consolidado anual: transferências ficam de fora para nada ser contado duas vezes. */
export function annualSummary(year) {
  const filled = year.filter(m => m.filled);
  const received = sum(year.map(m => m.newIncome));
  const spent = sum(year.map(m => m.manualSpent));
  const totals = categoryTotals(year.flatMap(m => m.items.filter(e => !e.isCarryover)));
  const n = filled.length;
  return {
    received, spent, totals, balance: received - spent, filledMonths: n,
    avgReceived: n ? Math.round(received / n) : 0,
    avgSpent: n ? Math.round(spent / n) : 0,
    budgets: ['fixasMeninas', 'investimentos', 'outros', 'lazer'].map((key, i) => {
      const rows = filled.map(m => m.budget.rows[i]);
      const limit = sum(rows.map(r => r.limit));
      const used = key === 'outros'
        ? sum(filled.map(m => m.totals.outros - m.deficit))
        : sum(rows.map(r => r.spent));
      return { key, label: ['Fixas + Meninas', 'Investimentos', 'Outros', 'Lazer'][i], limit, spent: used,
        usage: limit > 0 ? (used * 100) / limit : 0 };
    }),
  };
}
